import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

export const reviewInputSchema = z.object({
  orderItemId: z.uuid({ error: "Item pesanan tidak valid" }),
  rating: z
    .number({ error: "Beri nilai bintang" })
    .int({ error: "Nilai bintang tidak valid" })
    .min(1, { error: "Nilai minimal 1 bintang" })
    .max(5, { error: "Nilai maksimal 5 bintang" }),
  comment: z
    .string()
    .trim()
    .max(1000, { error: "Ulasan maksimal 1000 karakter" })
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

/** "Budi Santoso" -> "B***i S.", "Ani" -> "A***i", "Al" -> "A***". */
export function maskName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Pembeli";
  const chars = Array.from(words[0]);
  const first = chars[0].toUpperCase();
  const head = chars.length >= 3 ? `${first}***${chars[chars.length - 1]}` : `${first}***`;
  const initials = words.slice(1).map((w) => `${Array.from(w)[0].toUpperCase()}.`);
  return [head, ...initials].join(" ");
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export async function createReview(userId: string, input: unknown, now: Date = new Date()): Promise<{ id: string }> {
  const data = reviewInputSchema.parse(input);
  const item = await prisma.orderItem.findFirst({
    where: { id: data.orderItemId, order: { buyerId: userId } },
    include: { order: { select: { status: true } }, variant: { select: { productId: true } } },
  });
  if (!item) throw new AppError("NOT_FOUND", "Item pesanan tidak ditemukan", 404);
  if (item.order.status !== "COMPLETED") {
    throw new AppError("REVIEW_NOT_ALLOWED", "Ulasan hanya bisa diberikan untuk pesanan yang sudah selesai", 400);
  }
  const productId = item.variant.productId;
  const exists = () => new AppError("REVIEW_EXISTS", "Kamu sudah memberi ulasan untuk produk ini", 409);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
      if (await tx.review.findUnique({ where: { orderItemId: item.id }, select: { id: true } })) throw exists();

      const review = await tx.review.create({
        data: { orderItemId: item.id, productId, userId, rating: data.rating, comment: data.comment ?? null, createdAt: now },
        select: { id: true },
      });
      const p = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        select: { ratingAvg: true, ratingCount: true, storeId: true },
      });
      const n = p.ratingCount;
      await tx.product.update({
        where: { id: productId },
        data: { ratingAvg: round2((Number(p.ratingAvg) * n + data.rating) / (n + 1)), ratingCount: n + 1 },
      });
      // Lock order: product, then store. Serialises store-rating recomputes across the store's products.
      await tx.$queryRaw`SELECT id FROM stores WHERE id = ${p.storeId}::uuid FOR UPDATE`;
      const rated = await tx.product.findMany({
        where: { storeId: p.storeId, ratingCount: { gt: 0 } },
        select: { ratingAvg: true, ratingCount: true },
      });
      const total = rated.reduce((s, r) => s + r.ratingCount, 0);
      if (total > 0) {
        const sum = rated.reduce((s, r) => s + Number(r.ratingAvg) * r.ratingCount, 0);
        await tx.store.update({ where: { id: p.storeId }, data: { ratingAvg: round2(sum / total) } });
      }
      return review;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw exists();
    throw e;
  }
}

export type ReviewView = {
  id: string;
  authorName: string;
  rating: number;
  comment: string | null;
  variantLabel: string;
  createdAt: string;
};

export async function listProductReviews(
  productId: string,
  cursor?: string,
  limit = 10,
): Promise<{ items: ReviewView[]; nextCursor: string | null }> {
  if (!z.uuid().safeParse(productId).success) return { items: [], nextCursor: null };
  const validCursor = cursor && z.uuid().safeParse(cursor).success ? cursor : undefined;
  const rows = await prisma.review.findMany({
    where: { productId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(validCursor ? { cursor: { id: validCursor }, skip: 1 } : {}),
    include: { user: { select: { fullName: true } }, orderItem: { select: { variantLabelSnapshot: true } } },
  });
  const page = rows.slice(0, limit);
  return {
    items: page.map((r) => ({
      id: r.id,
      authorName: maskName(r.user.fullName),
      rating: r.rating,
      comment: r.comment,
      variantLabel: r.orderItem.variantLabelSnapshot,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  };
}
