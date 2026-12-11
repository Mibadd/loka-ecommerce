import type { PrismaClient } from "@prisma/client";
import { addToCart } from "@/lib/cart";
import { createCheckout, type ShippingChoice } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { acceptOrder, confirmReceived, shipOrder } from "@/lib/fulfillment";

export const DEMO_NOTE = "Pesanan demo LOKA";
const BUYER_EMAIL = "buyer@loka.id";
const JNT_REG: ShippingChoice = { courierCode: "jnt", service: "REG" };
const HOUR = 3600_000;
const DAY = 24 * HOUR;

type Plan = { kind: "COMPLETED" | "SHIPPED" | "PAID"; paidAgo: number; shipAgo?: number };

// Per store: two completed orders (20 and 12 days ago), one in transit, one freshly paid.
const PLANS: Plan[] = [
  { kind: "COMPLETED", paidAgo: 20 * DAY },
  { kind: "COMPLETED", paidAgo: 12 * DAY },
  { kind: "SHIPPED", paidAgo: 1 * DAY, shipAgo: 6 * HOUR },
  { kind: "PAID", paidAgo: 3 * HOUR },
];

/**
 * Creates historical demo orders for buyer@loka.id in every seed store, driven through the real
 * checkout, payment and fulfillment services with past timestamps. Demo orders are marked with
 * `buyerNote = DEMO_NOTE`; idempotency is per store: a store that already has a demo order is skipped,
 * so a run that failed halfway is completed by the next run. `opts.storeCodes` limits the stores seeded.
 * Services use the shared Prisma client, so `DATABASE_URL` must already point at the target database.
 * Payments are simulated (mock mode is forced internally while seeding).
 */
export async function seedDemoData(
  prisma: PrismaClient,
  now: Date = new Date(),
  opts: { storeCodes?: string[] } = {},
): Promise<{ created: boolean }> {
  if (process.env.NODE_ENV === "production") throw new Error("Data demo tidak boleh dibuat di production");

  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: BUYER_EMAIL } });
  const address = await prisma.address.findFirstOrThrow({ where: { userId: buyer.id }, orderBy: { isDefault: "desc" } });
  const allStores = await prisma.store.findMany({ orderBy: { code: "asc" } });
  const stores = opts.storeCodes ? allStores.filter((s) => opts.storeCodes!.includes(s.code)) : allStores;

  const pending = [];
  for (const store of stores) {
    if ((await prisma.order.count({ where: { storeId: store.id, buyerNote: DEMO_NOTE } })) === 0) pending.push(store);
  }
  if (pending.length === 0) return { created: false };

  const previousMode = process.env.MIDTRANS_MODE;
  process.env.MIDTRANS_MODE = "mock";

  // Park the buyer's real cart so checkout only sees the demo items.
  const cart = await prisma.cart.findUnique({ where: { userId: buyer.id }, include: { items: true } });
  const parked = cart?.items ?? [];
  if (cart) await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  let created = false;
  try {
    for (const store of pending) {
      const variants = await prisma.productVariant.findMany({
        where: { isActive: true, stock: { gte: 1 }, product: { storeId: store.id, status: "ACTIVE" } },
        orderBy: [{ productId: "asc" }, { sku: "asc" }],
        select: { id: true, productId: true, stock: true },
      });
      if (variants.length === 0) continue;

      // Remaining stock per variant, so planned quantities never exceed what is available.
      const remaining = new Map(variants.map((v) => [v.id, v.stock]));
      const pick = (start: number, qty: number, notProductId?: string) => {
        for (let k = 0; k < variants.length; k++) {
          const v = variants[(start + k) % variants.length];
          if (v.productId === notProductId || (remaining.get(v.id) ?? 0) < qty) continue;
          remaining.set(v.id, remaining.get(v.id)! - qty);
          return v;
        }
        return null;
      };

      for (let i = 0; i < PLANS.length; i++) {
        const plan = PLANS[i];
        const qty = (i % 2) + 1;
        const first = pick(i, qty);
        if (!first) throw new Error(`Stok toko ${store.code} tidak cukup untuk membuat data demo`);
        const lines = [{ variantId: first.id, qty }];
        if (i % 2 === 1) {
          const second = pick(i + 1, 1, first.productId);
          if (second) lines.push({ variantId: second.id, qty: 1 });
        }
        const paidAt = new Date(now.getTime() - plan.paidAgo);
        for (const l of lines) await addToCart(buyer.id, l.variantId, l.qty);

        const co = await createCheckout(
          buyer.id,
          { addressId: address.id, shipping: { [store.id]: JNT_REG }, notes: { [store.id]: DEMO_NOTE } },
          paidAt,
        );
        created = true;
        await prisma.$transaction((tx) =>
          transitionPayment(tx, co.paymentId, { payment: "SETTLEMENT", order: "PAID" }, "Pembayaran demo", { paidAt }, paidAt),
        );
        if (plan.kind === "PAID") continue;

        const order = await prisma.order.findFirstOrThrow({ where: { paymentId: co.paymentId } });
        const acceptedAt = new Date(paidAt.getTime() + HOUR);
        await acceptOrder(store.id, order.id, acceptedAt);
        const shippedAt =
          plan.kind === "SHIPPED" ? new Date(now.getTime() - plan.shipAgo!) : new Date(paidAt.getTime() + 3 * HOUR);
        await shipOrder(store.id, order.id, { simulatePickup: true }, shippedAt);
        if (plan.kind === "COMPLETED") await confirmReceived(buyer.id, order.id, new Date(shippedAt.getTime() + DAY));
      }
    }
  } finally {
    if (previousMode === undefined) delete process.env.MIDTRANS_MODE;
    else process.env.MIDTRANS_MODE = previousMode;
    try {
      // Drop any leftover demo lines, then put the buyer's original cart back exactly as it was.
      const current = await prisma.cart.findUnique({ where: { userId: buyer.id } });
      if (current) await prisma.cartItem.deleteMany({ where: { cartId: current.id } });
      if (current && parked.length > 0) {
        await prisma.cartItem.createMany({
          data: parked.map((it) => ({ cartId: current.id, variantId: it.variantId, quantity: it.quantity, isSelected: it.isSelected })),
        });
      }
    } catch (restoreErr) {
      console.error("Gagal memulihkan keranjang pembeli setelah seed demo:", restoreErr);
    }
  }
  return { created };
}
