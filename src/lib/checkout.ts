import { z } from "zod";
import type { Address, Prisma, PrismaClient, Voucher } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { getCart, isPurchasable, ownStoreError, type CartGroup } from "@/lib/cart";
import {
  getShippingOptions,
  type CourierCode,
  type ServiceLevel,
  type ShippingOption,
} from "@/lib/shipping-simulator";
import {
  priceCheckout,
  VOUCHER_REASONS,
  type PricedOrder,
  type PricingError,
  type VoucherRule,
} from "@/lib/pricing";
import { createSnapTransaction, isMockPaymentsDisabled } from "@/lib/midtrans/client";
import { invoiceNumber, paymentOrderId } from "@/lib/ids";
import { transitionPayment } from "@/lib/payments";
import { mapCheckoutTxError } from "@/lib/db-errors";

export type UserAddress = Address;
export type ShippingChoice = { courierCode: CourierCode; service: ServiceLevel };
export type CheckoutInput = {
  addressId: string;
  shipping: Record<string, ShippingChoice>;
  notes?: Record<string, string>;
  storeVoucherCodes?: Record<string, string>;
  platformVoucherCode?: string;
  /** Grand total of the quote the buyer last saw; a different server total is refused (TOTAL_CHANGED). */
  expectedGrandTotal?: number;
};
export type QuoteGroup = CartGroup & {
  weightGram: number;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;
  priced: PricedOrder | null;
};
export type CheckoutQuote = { address: UserAddress | null; groups: QuoteGroup[]; grandTotal: number; errors: PricingError[] };
export type CheckoutResult = { paymentId: string; midtransOrderId: string; snapToken: string; redirectUrl: string };

// Request bodies. Unknown keys (e.g. a client-sent `total`) are stripped by z.object.
const shippingChoiceSchema = z.object({
  courierCode: z.enum(["jne", "jnt", "sicepat"]),
  service: z.enum(["REG", "NEXTDAY", "INSTANT"]),
});
export const checkoutInputSchema = z.object({
  addressId: z.string().min(1),
  shipping: z.record(z.string(), shippingChoiceSchema),
  notes: z.record(z.string(), z.string().trim().max(200)).optional(),
  storeVoucherCodes: z.record(z.string(), z.string().trim().max(40)).optional(),
  platformVoucherCode: z.string().trim().max(40).optional(),
  expectedGrandTotal: z.number().int().nonnegative().optional(),
});
export const quoteInputSchema = checkoutInputSchema.partial();

export const PAYMENT_EXPIRY_HOURS = 24;

type Db = PrismaClient | Prisma.TransactionClient;
type Place = { city: string; province: string };

const emptyError = (soldOut = false) =>
  new AppError(
    "EMPTY",
    soldOut ? "Produk yang dipilih sudah habis atau tidak tersedia" : "Tidak ada produk yang dipilih untuk checkout",
    400,
  );

/** Quote and checkout price store groups in the same (store id) order. */
const byStoreId = <T extends { store: { id: string } }>(a: T, b: T) => (a.store.id < b.store.id ? -1 : a.store.id > b.store.id ? 1 : 0);

async function findOwnedAddress(userId: string, addressId: string): Promise<Address> {
  const address = z.uuid().safeParse(addressId).success
    ? await prisma.address.findFirst({ where: { id: addressId, userId } })
    : null;
  if (!address) throw new AppError("INVALID_ADDRESS", "Alamat pengiriman tidak valid", 400);
  return address;
}

const toRule = (v: Voucher): VoucherRule => ({
  id: v.id,
  code: v.code,
  scope: v.scope,
  storeId: v.storeId,
  discountType: v.discountType,
  discountValue: v.discountValue,
  maxDiscount: v.maxDiscount,
  minPurchase: v.minPurchase,
  quota: v.quota,
  usedCount: v.usedCount,
  startsAt: v.startsAt,
  endsAt: v.endsAt,
  isActive: v.isActive,
});

type VoucherPlan = { byStore: Map<string, VoucherRule>; platform: VoucherRule | null; errors: PricingError[] };

/** Look up the requested codes (case-insensitive). Unknown codes become "Voucher tidak ditemukan" errors. */
async function resolveVouchers(db: Db, storeIds: string[], input: Partial<CheckoutInput>): Promise<VoucherPlan> {
  const norm = (c: string | undefined) => (c ?? "").trim().toUpperCase();
  const storeCodes = new Map<string, string>();
  for (const id of storeIds) {
    const code = norm(input.storeVoucherCodes?.[id]);
    if (code) storeCodes.set(id, code);
  }
  const platformCode = norm(input.platformVoucherCode);
  const codes = [...new Set([...storeCodes.values(), ...(platformCode ? [platformCode] : [])])];
  const rows = codes.length
    ? await db.voucher.findMany({ where: { code: { in: codes, mode: "insensitive" } } })
    : [];
  const byCode = new Map(rows.map((v) => [v.code.toUpperCase(), toRule(v)]));

  const errors: PricingError[] = [];
  const byStore = new Map<string, VoucherRule>();
  for (const [storeId, code] of storeCodes) {
    const v = byCode.get(code);
    if (v) byStore.set(storeId, v);
    else errors.push({ code, reason: VOUCHER_REASONS.notFound });
  }
  let platform: VoucherRule | null = null;
  if (platformCode) {
    platform = byCode.get(platformCode) ?? null;
    if (!platform) errors.push({ code: platformCode, reason: VOUCHER_REASONS.notFound });
  }
  return { byStore, platform, errors };
}

type PlanInput = { storeId: string; origin: Place; items: { unitPrice: number; quantity: number; weightGram: number }[] };
type PlannedGroup = {
  weightGram: number;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;
  order: PricedOrder;
};

/**
 * Shipping options per store from the simulator, the chosen option (null if missing or not
 * offered), and pricing for every group. Groups without a valid choice are priced with
 * shipping 0 so voucher eligibility still sees the whole selection.
 */
function planGroups(
  groups: PlanInput[],
  dest: Place | null,
  shipping: Record<string, ShippingChoice> | undefined,
  vouchers: VoucherPlan,
  now: Date,
): { groups: PlannedGroup[]; errors: PricingError[] } {
  const ship = groups.map((g) => {
    const weightGram = g.items.reduce((s, i) => s + i.weightGram * i.quantity, 0);
    const shippingOptions = dest
      ? getShippingOptions({ origin: g.origin, dest: { city: dest.city, province: dest.province }, weightGram })
      : [];
    const choice = shipping?.[g.storeId];
    const selectedShipping = choice
      ? (shippingOptions.find((o) => o.courierCode === choice.courierCode && o.service === choice.service) ?? null)
      : null;
    return { weightGram, shippingOptions, selectedShipping };
  });
  const priced = priceCheckout(
    groups.map((g, i) => ({
      storeId: g.storeId,
      items: g.items.map((it) => ({ unitPrice: it.unitPrice, quantity: it.quantity })),
      shippingCost: ship[i].selectedShipping?.cost ?? 0,
      storeVoucher: vouchers.byStore.get(g.storeId) ?? null,
    })),
    vouchers.platform,
    now,
  );
  return {
    groups: ship.map((s, i) => ({ ...s, order: priced.orders[i] })),
    errors: [...vouchers.errors, ...priced.errors],
  };
}

export async function buildCheckoutQuote(userId: string, input: Partial<CheckoutInput>): Promise<CheckoutQuote> {
  const address = input.addressId
    ? await findOwnedAddress(userId, input.addressId)
    : await prisma.address.findFirst({ where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });

  const cart = await getCart(userId);
  const groups = cart.groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.isSelected && i.isAvailable) }))
    .filter((g) => g.items.length > 0)
    .sort(byStoreId);

  const vouchers = await resolveVouchers(prisma, groups.map((g) => g.store.id), input);
  const plan = planGroups(
    groups.map((g) => ({ storeId: g.store.id, origin: g.store, items: g.items })),
    address,
    input.shipping,
    vouchers,
    new Date(),
  );
  const quoteGroups: QuoteGroup[] = groups.map((g, i) => {
    const p = plan.groups[i];
    return {
      ...g,
      weightGram: p.weightGram,
      shippingOptions: p.shippingOptions,
      selectedShipping: p.selectedShipping,
      priced: p.selectedShipping ? p.order : null,
    };
  });
  const grandTotal = quoteGroups.reduce((s, g) => s + (g.priced?.total ?? 0), 0);
  return { address, groups: quoteGroups, grandTotal, errors: plan.errors };
}

type LockedVariant = { id: string; sku: string; price: number; stock: number; isActive: boolean; productStatus: string };
type SnapItem = { id: string; price: number; quantity: number; name: string };

/**
 * One Midtrans payment for every selected cart line, one order per store.
 * Lock order: cart row, then variant rows by id. Prices, shipping and discounts all
 * come from the database and the simulator; nothing numeric is taken from the client.
 */
export async function createCheckout(userId: string, input: CheckoutInput, now: Date = new Date()): Promise<CheckoutResult> {
  if (isMockPaymentsDisabled()) {
    // Production without a real Midtrans key: refuse before anything is reserved.
    throw new AppError("PAYMENT_GATEWAY", "Pembayaran belum dikonfigurasi", 503);
  }
  const address = await findOwnedAddress(userId, input.addressId);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { fullName: true, email: true, phone: true },
  });

  // Database failures (timeouts, deadlocks, CHECK violations) become CHECKOUT_BUSY / OUT_OF_STOCK.
  const created = await prisma.$transaction(
    async (tx) => {
      // 1. Lock the cart: a second concurrent checkout by the same buyer waits here, then sees EMPTY.
      const carts = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM carts WHERE user_id = ${userId}::uuid FOR UPDATE`;
      if (carts.length === 0) throw emptyError();
      const cartItems = await tx.cartItem.findMany({
        where: { cartId: carts[0].id, isSelected: true },
        orderBy: { createdAt: "asc" },
        include: {
          variant: {
            include: {
              product: {
                include: { store: true, images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 } },
              },
            },
          },
        },
      });
      if (cartItems.length === 0) throw emptyError();
      if (cartItems.some((ci) => ci.variant.product.store.ownerId === userId)) throw ownStoreError();

      // 2. Lock the variants in id order (consistent order avoids deadlocks between buyers).
      const variantIds = cartItems.map((ci) => ci.variantId);
      const locked = await tx.$queryRaw<LockedVariant[]>`
        SELECT v.id::text AS id, v.sku, v.price, v.stock, v.is_active AS "isActive", p.status::text AS "productStatus"
        FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE v.id = ANY(${variantIds}::uuid[])
        ORDER BY v.id
        FOR UPDATE OF v`;
      const lockedById = new Map(locked.map((r) => [r.id, r]));

      const all = cartItems.map((ci) => {
        const v = lockedById.get(ci.variantId)!;
        const p = ci.variant.product;
        return {
          cartItemId: ci.id,
          variantId: ci.variantId,
          sku: v.sku,
          unitPrice: v.price,
          stock: v.stock,
          isAvailable: isPurchasable(v, v.productStatus),
          quantity: ci.quantity,
          productName: p.name,
          variantLabel: [ci.variant.color, ci.variant.size].filter(Boolean).join(" / "),
          imageUrl: p.images[0]?.url ?? null,
          weightGram: p.weightGram,
          store: p.store,
        };
      });

      // 3. Availability and stock. Sold-out / inactive lines are skipped (the cart and the
      //    quote already treat them as unselected) and stay in the cart.
      const lines = all.filter((l) => l.isAvailable);
      if (lines.length === 0) throw emptyError(true);
      const shortages = lines
        .filter((l) => l.stock < l.quantity)
        .map((l) => ({
          variantId: l.variantId,
          name: l.variantLabel ? `${l.productName} (${l.variantLabel})` : l.productName,
          requested: l.quantity,
          available: l.stock,
        }));
      if (shortages.length > 0) {
        throw new AppError("OUT_OF_STOCK", "Stok tidak mencukupi untuk beberapa produk", 409, shortages);
      }

      // 4. Price per store with DB prices and the simulator cost of the chosen option.
      const groupMap = new Map<string, { store: (typeof lines)[number]["store"]; lines: typeof lines }>();
      for (const l of lines) {
        const g = groupMap.get(l.store.id) ?? { store: l.store, lines: [] };
        g.lines.push(l);
        groupMap.set(l.store.id, g);
      }
      const groups = [...groupMap.values()].sort(byStoreId);
      const vouchers = await resolveVouchers(tx, groups.map((g) => g.store.id), input);
      const plan = planGroups(
        groups.map((g) => ({ storeId: g.store.id, origin: g.store, items: g.lines })),
        address,
        input.shipping,
        vouchers,
        now,
      );
      const noShipping = groups.filter((_, i) => !plan.groups[i].selectedShipping);
      if (noShipping.length > 0) {
        throw new AppError(
          "INVALID_SHIPPING",
          "Pilih layanan pengiriman yang tersedia untuk setiap toko",
          400,
          noShipping.map((g) => ({ storeId: g.store.id, storeName: g.store.name })),
        );
      }
      if (plan.errors.length > 0) {
        throw new AppError("VOUCHER_INVALID", plan.errors[0].reason, 400, plan.errors);
      }
      // Midtrans rejects a zero gross amount; refuse before anything is reserved.
      const grossAmount = plan.groups.reduce((s, g) => s + g.order.total, 0);
      // Never charge an amount the buyer has not seen (e.g. a line sold out since the quote).
      if (input.expectedGrandTotal !== undefined && input.expectedGrandTotal !== grossAmount) {
        throw new AppError("TOTAL_CHANGED", "Total pembayaran berubah. Silakan periksa kembali pesananmu.", 409, {
          previous: input.expectedGrandTotal,
          current: grossAmount,
        });
      }
      if (grossAmount < 1) throw new AppError("VOUCHER_INVALID", "Total pembayaran tidak valid", 400);

      // 5. Reserve stock (rows are locked; CHECK (stock >= 0) is the last line of defence).
      for (const l of [...lines].sort((a, b) => (a.variantId < b.variantId ? -1 : 1))) {
        await tx.productVariant.update({ where: { id: l.variantId }, data: { stock: { decrement: l.quantity } } });
      }

      // 6. Payment + one order per store.
      const [{ seq }] = await tx.$queryRaw<{ seq: bigint }[]>`SELECT nextval('payment_seq') AS seq`;
      const seqNo = Number(seq);
      const midtransOrderId = paymentOrderId(seqNo, now);
      const expiredAt = new Date(now.getTime() + PAYMENT_EXPIRY_HOURS * 3600 * 1000);
      const payment = await tx.payment.create({
        data: { buyerId: userId, midtransOrderId, grossAmount: BigInt(grossAmount), status: "PENDING", expiredAt },
      });

      const addressSnapshot = {
        label: address.label,
        recipientName: address.recipientName,
        phone: address.phone,
        province: address.province,
        city: address.city,
        district: address.district,
        postalCode: address.postalCode,
        fullAddress: address.fullAddress,
      };
      const statusHistory = [{ status: "PENDING_PAYMENT", at: now.toISOString() }];
      const snapItems: SnapItem[] = [];
      let totalDiscount = 0;

      for (const [i, g] of groups.entries()) {
        const priced = plan.groups[i].order;
        const option = plan.groups[i].selectedShipping!;
        const note = input.notes?.[g.store.id]?.trim().slice(0, 200) || null;
        await tx.order.create({
          data: {
            invoiceNumber: invoiceNumber(g.store.code, seqNo, now),
            buyerId: userId,
            storeId: g.store.id,
            paymentId: payment.id,
            storeVoucherId: vouchers.byStore.get(g.store.id)?.id ?? null,
            platformVoucherId: vouchers.platform?.id ?? null,
            shippingAddressSnapshot: addressSnapshot,
            courierCode: option.courierCode,
            serviceLevel: option.service,
            serviceName: option.serviceName,
            subtotalAmount: priced.subtotal,
            shippingCost: priced.shippingCost,
            storeDiscount: priced.storeDiscount,
            platformDiscount: priced.platformDiscount,
            shippingDiscount: priced.shippingDiscount,
            platformFee: priced.platformFee,
            totalAmount: priced.total,
            statusHistory,
            buyerNote: note,
            expiredAt,
            items: {
              create: g.lines.map((l) => ({
                variantId: l.variantId,
                productNameSnapshot: l.productName,
                variantLabelSnapshot: l.variantLabel,
                imageUrlSnapshot: l.imageUrl,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
                subtotal: l.unitPrice * l.quantity,
              })),
            },
          },
        });
        for (const l of g.lines) {
          snapItems.push({
            id: l.sku,
            price: l.unitPrice,
            quantity: l.quantity,
            name: l.variantLabel ? `${l.productName} ${l.variantLabel}` : l.productName,
          });
        }
        snapItems.push({ id: `SHIPPING-${g.store.code}`, price: priced.shippingCost, quantity: 1, name: `Ongkir ${g.store.name}` });
        totalDiscount += priced.storeDiscount + priced.platformDiscount + priced.shippingDiscount;
      }
      if (totalDiscount > 0) snapItems.push({ id: "DISCOUNT", price: -totalDiscount, quantity: 1, name: "Diskon" });

      // 7. Count voucher usage; the conditional update re-checks quota under the row lock.
      const used = new Map<string, VoucherRule>();
      for (const v of [...vouchers.byStore.values(), ...(vouchers.platform ? [vouchers.platform] : [])]) used.set(v.id, v);
      for (const v of [...used.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const n = await tx.$executeRaw`
          UPDATE vouchers SET used_count = used_count + 1 WHERE id = ${v.id}::uuid AND used_count < quota`;
        if (n === 0) {
          throw new AppError("VOUCHER_INVALID", VOUCHER_REASONS.quota, 400, [{ code: v.code, reason: VOUCHER_REASONS.quota }]);
        }
      }

      // 8. The checked-out lines leave the cart.
      await tx.cartItem.deleteMany({ where: { id: { in: lines.map((l) => l.cartItemId) } } });

      return { paymentId: payment.id, midtransOrderId, grossAmount, snapItems };
    },
    { timeout: 15000 },
  ).catch((e: unknown) => {
    throw mapCheckoutTxError(e);
  });

  let snap: { token: string; redirectUrl: string };
  try {
    snap = await createSnapTransaction({
      orderId: created.midtransOrderId,
      grossAmount: created.grossAmount,
      customer: { firstName: user.fullName, email: user.email, phone: user.phone ?? address.phone },
      items: created.snapItems,
      expiryHours: PAYMENT_EXPIRY_HOURS,
    });
  } catch (e) {
    console.error(`[checkout] Snap transaction failed for ${created.midtransOrderId}`, e);
    try {
      await prisma.$transaction(
        async (tx) => {
          const cancelled = await transitionPayment(
            tx,
            created.paymentId,
            { payment: "CANCELLED", order: "CANCELLED" },
            "Gagal membuat transaksi di gateway pembayaran",
            undefined,
            now,
          );
          if (!cancelled) return;
          // Give the buyer their cart back; lines they re-added meanwhile win.
          const items = await tx.orderItem.findMany({
            where: { order: { paymentId: created.paymentId } },
            select: { variantId: true, quantity: true },
          });
          const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
          await tx.cartItem.createMany({
            skipDuplicates: true,
            data: items.map((it) => ({ cartId: cart.id, variantId: it.variantId, quantity: it.quantity, isSelected: true })),
          });
        },
        { timeout: 15000 },
      );
    } catch (cleanupError) {
      console.error(`[checkout] cleanup after gateway failure failed for ${created.midtransOrderId}`, cleanupError);
    }
    throw new AppError("PAYMENT_GATEWAY", "Gagal menghubungi gateway pembayaran. Silakan coba lagi.", 502);
  }

  await prisma.payment.update({
    where: { id: created.paymentId },
    data: { snapToken: snap.token, snapRedirectUrl: snap.redirectUrl || null },
  });
  return {
    paymentId: created.paymentId,
    midtransOrderId: created.midtransOrderId,
    snapToken: snap.token,
    redirectUrl: snap.redirectUrl,
  };
}
