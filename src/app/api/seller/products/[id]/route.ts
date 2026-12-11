import { requireSeller } from "@/lib/seller-session";
import { getSellerProduct, updateProduct } from "@/lib/seller-products";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { store } = await requireSeller();
    const { id } = await ctx.params;
    return Response.json(await getSellerProduct(store.id, id));
  } catch (e) {
    return toResponse(e);
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { store } = await requireSeller();
    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    return Response.json(await updateProduct(store.id, id, body));
  } catch (e) {
    return toResponse(e);
  }
}
