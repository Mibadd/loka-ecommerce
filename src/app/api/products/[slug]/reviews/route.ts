import { prisma } from "@/lib/prisma";
import { listProductReviews } from "@/lib/reviews";
import { AppError, toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const product = await prisma.product.findFirst({ where: { slug, status: "ACTIVE" }, select: { id: true } });
    if (!product) throw new AppError("NOT_FOUND", "Produk tidak ditemukan", 404);
    const cursor = new URL(req.url).searchParams.get("cursor") ?? undefined;
    return Response.json(await listProductReviews(product.id, cursor));
  } catch (e) {
    return toResponse(e);
  }
}
