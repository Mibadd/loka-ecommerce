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
 * `buyerNote = DEMO_NOTE`; if any exist the call is a no-op. Services use the shared Prisma
 * client, so `DATABASE_URL` must already point at the target database. Runs in mock payment mode only.
 */
export async function seedDemoData(prisma: PrismaClient, now: Date = new Date()): Promise<{ created: boolean }> {
  if (await prisma.order.count({ where: { buyerNote: DEMO_NOTE } })) return { created: false };
  if (process.env.NODE_ENV === "production") throw new Error("Data demo tidak boleh dibuat di production");

  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: BUYER_EMAIL } });
  const address = await prisma.address.findFirstOrThrow({ where: { userId: buyer.id }, orderBy: { isDefault: "desc" } });
  const stores = await prisma.store.findMany({ orderBy: { code: "asc" } });

  const previousMode = process.env.MIDTRANS_MODE;
  process.env.MIDTRANS_MODE = "mock";

  // Park the buyer's real cart so checkout only sees the demo items.
  const cart = await prisma.cart.findUnique({ where: { userId: buyer.id }, include: { items: true } });
  const parked = cart?.items ?? [];
  if (cart) await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  try {
    for (const store of stores) {
      const products = await prisma.product.findMany({
        where: { storeId: store.id, status: "ACTIVE", variants: { some: { isActive: true, stock: { gte: 4 } } } },
        orderBy: { id: "asc" },
        include: { variants: { where: { isActive: true, stock: { gte: 4 } }, orderBy: { sku: "asc" } } },
      });
      if (products.length === 0) continue;

      for (let i = 0; i < PLANS.length; i++) {
        const plan = PLANS[i];
        const lines = [{ variantId: products[i % products.length].variants[0].id, qty: (i % 2) + 1 }];
        if (products.length > 1 && i % 2 === 1) {
          lines.push({ variantId: products[(i + 1) % products.length].variants[0].id, qty: 1 });
        }
        const paidAt = new Date(now.getTime() - plan.paidAgo);
        for (const l of lines) await addToCart(buyer.id, l.variantId, l.qty);

        const co = await createCheckout(
          buyer.id,
          { addressId: address.id, shipping: { [store.id]: JNT_REG }, notes: { [store.id]: DEMO_NOTE } },
          paidAt,
        );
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
    if (cart && parked.length > 0) {
      for (const it of parked) {
        await prisma.cartItem.upsert({
          where: { cartId_variantId: { cartId: cart.id, variantId: it.variantId } },
          create: { cartId: cart.id, variantId: it.variantId, quantity: it.quantity, isSelected: it.isSelected },
          update: { quantity: it.quantity, isSelected: it.isSelected },
        });
      }
    }
  }
  return { created: true };
}
