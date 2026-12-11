import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { addToCart } from "@/lib/cart";
import { createCheckout } from "@/lib/checkout";
import { transitionPayment } from "@/lib/payments";
import { acceptOrder, shipOrder, confirmReceived } from "@/lib/fulfillment";
import { getOrderForUser } from "@/lib/orders";
import { createReview, listProductReviews } from "@/lib/reviews";
import { getProductDetail } from "@/lib/catalog";

process.env.MIDTRANS_MODE = "mock";

const T = new Date("2026-12-10T00:00:00Z");
const SLUG = "loka-heavyweight-boxy-tee-offwhite";
let buyerId: string;
let lkeId: string;

async function paidOrder(sku = "LOKA-TEE-001-OW-M", qty = 1) {
  const addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
  const v = await prisma.productVariant.findUniqueOrThrow({ where: { sku } });
  await addToCart(buyerId, v.id, qty);
  const co = await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });
  await prisma.$transaction((tx) =>
    transitionPayment(tx, co.paymentId, { payment: "SETTLEMENT", order: "PAID" }, "test", { paidAt: T }, T),
  );
  return prisma.order.findFirstOrThrow({ where: { paymentId: co.paymentId } });
}
async function completedOrder(sku?: string) {
  const o = await paidOrder(sku);
  await acceptOrder(lkeId, o.id, T);
  await shipOrder(lkeId, o.id, { simulatePickup: true }, T);
  await confirmReceived(buyerId, o.id, T);
  return o;
}
const firstItem = (orderId: string) => prisma.orderItem.findFirstOrThrow({ where: { orderId }, orderBy: { id: "asc" } });

describe("reviews", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
  });

  it("creates a review and updates product and store ratings", async () => {
    const before = await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } });
    expect(Number(before.ratingAvg)).toBe(4.9);
    expect(before.ratingCount).toBe(426);
    const o = await completedOrder();
    const item = await firstItem(o.id);
    const { id } = await createReview(buyerId, { orderItemId: item.id, rating: 1, comment: "  kurang  " });
    expect(id).toBeTruthy();
    const after = await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } });
    expect(Number(after.ratingAvg)).toBe(4.89);
    expect(after.ratingCount).toBe(427);
    const prods = await prisma.product.findMany({ where: { storeId: lkeId, ratingCount: { gt: 0 } } });
    const num = prods.reduce((s, p) => s + Number(p.ratingAvg) * p.ratingCount, 0);
    const den = prods.reduce((s, p) => s + p.ratingCount, 0);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: lkeId } });
    expect(Number(store.ratingAvg)).toBeCloseTo(num / den, 2);
    expect((await prisma.review.findUniqueOrThrow({ where: { id } })).comment).toBe("kurang");
  });

  it("rejects a second review of the same item", async () => {
    const item = await firstItem((await completedOrder()).id);
    await createReview(buyerId, { orderItemId: item.id, rating: 5 });
    await expect(createReview(buyerId, { orderItemId: item.id, rating: 4 })).rejects.toMatchObject({
      code: "REVIEW_EXISTS",
      status: 409,
    });
    expect((await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } })).ratingCount).toBe(427);
  });

  it("rejects concurrent duplicates with a single review", async () => {
    const item = await firstItem((await completedOrder()).id);
    const r = await Promise.allSettled([
      createReview(buyerId, { orderItemId: item.id, rating: 5 }),
      createReview(buyerId, { orderItemId: item.id, rating: 5 }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const lost = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toMatchObject({ code: "REVIEW_EXISTS" });
    expect(await prisma.review.count()).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } })).ratingCount).toBe(427);
  });

  it("rejects a review for an order that is not completed", async () => {
    const o = await paidOrder();
    await acceptOrder(lkeId, o.id, T);
    await shipOrder(lkeId, o.id, { simulatePickup: true }, T);
    const item = await firstItem(o.id);
    await expect(createReview(buyerId, { orderItemId: item.id, rating: 5 })).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
      status: 400,
    });
  });

  it("hides another user's item as NOT_FOUND", async () => {
    const item = await firstItem((await completedOrder()).id);
    const other = await prisma.user.findFirstOrThrow({ where: { id: { not: buyerId } } });
    await expect(createReview(other.id, { orderItemId: item.id, rating: 5 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createReview(buyerId, { orderItemId: "11111111-1111-4111-8111-111111111111", rating: 5 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("exposes canReview and reviewId on the order detail", async () => {
    const o = await completedOrder();
    const item = await firstItem(o.id);
    let d = await getOrderForUser(buyerId, o.id, T);
    expect(d.items[0]).toMatchObject({ canReview: true, reviewId: null });
    const { id } = await createReview(buyerId, { orderItemId: item.id, rating: 5 });
    d = await getOrderForUser(buyerId, o.id, T);
    expect(d.items[0]).toMatchObject({ canReview: false, reviewId: id });
  });

  it("lists reviews newest first with masked names and pagination", async () => {
    const product = await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } });
    await prisma.user.update({ where: { id: buyerId }, data: { fullName: "Budi Santoso" } });
    const o1 = await completedOrder();
    const o2 = await completedOrder();
    const i1 = await firstItem(o1.id);
    const i2 = await firstItem(o2.id);
    const r1 = await createReview(buyerId, { orderItemId: i1.id, rating: 5, comment: "pertama" }, new Date("2026-12-10T01:00:00Z"));
    const r2 = await createReview(buyerId, { orderItemId: i2.id, rating: 4 }, new Date("2026-12-10T02:00:00Z"));
    const p1 = await listProductReviews(product.id, undefined, 1);
    expect(p1.items.map((r) => r.id)).toEqual([r2.id]);
    expect(p1.items[0]).toMatchObject({ authorName: "B***i S.", rating: 4, comment: null });
    expect(p1.items[0].variantLabel).toBe(i2.variantLabelSnapshot);
    expect(p1.nextCursor).toBe(r2.id);
    const p2 = await listProductReviews(product.id, p1.nextCursor!, 1);
    expect(p2.items.map((r) => r.id)).toEqual([r1.id]);
    expect(p2.nextCursor).toBeNull();
  });

  it("pages without duplicates or skips when createdAt ties", async () => {
    const product = await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } });
    const same = new Date("2026-12-10T03:00:00Z");
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const item = await firstItem((await completedOrder()).id);
      ids.push((await createReview(buyerId, { orderItemId: item.id, rating: 5 }, same)).id);
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 5; guard++) {
      const page = await listProductReviews(product.id, cursor, 1);
      seen.push(...page.items.map((r) => r.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(new Set(seen).size).toBe(3);
  });

  it("concurrent reviews on two products keep the store rating consistent", async () => {
    const tee = await prisma.product.findUniqueOrThrow({ where: { slug: SLUG } });
    const otherVariant = await prisma.productVariant.findFirstOrThrow({
      where: { product: { storeId: lkeId, id: { not: tee.id }, status: "ACTIVE" }, stock: { gt: 2 }, isActive: true },
    });
    const i1 = await firstItem((await completedOrder()).id);
    const i2 = await firstItem((await completedOrder(otherVariant.sku)).id);
    let running: Promise<{ id: string }>[] = [];
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM stores WHERE id = ${lkeId}::uuid FOR UPDATE`;
        running = [
          createReview(buyerId, { orderItemId: i1.id, rating: 1 }),
          createReview(buyerId, { orderItemId: i2.id, rating: 1 }),
        ];
        await new Promise((r) => setTimeout(r, 300));
      },
      { timeout: 10000 },
    );
    const r = await Promise.allSettled(running);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    const prods = await prisma.product.findMany({ where: { storeId: lkeId, ratingCount: { gt: 0 } } });
    const num = prods.reduce((s, p) => s + Number(p.ratingAvg) * p.ratingCount, 0);
    const den = prods.reduce((s, p) => s + p.ratingCount, 0);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: lkeId } });
    expect(Number(store.ratingAvg)).toBeCloseTo(num / den, 2);
  });

  it("includes ratingCount and the first reviews page in product detail", async () => {
    const empty = await getProductDetail(SLUG);
    expect(empty!.ratingCount).toBe(426);
    expect(empty!.reviews.items).toEqual([]);
    const item = await firstItem((await completedOrder()).id);
    await createReview(buyerId, { orderItemId: item.id, rating: 5 });
    const d = await getProductDetail(SLUG);
    expect(d!.ratingCount).toBe(427);
    expect(d!.reviews.items).toHaveLength(1);
  });
});
