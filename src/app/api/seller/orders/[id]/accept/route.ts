import { requireSeller } from "@/lib/seller-session";
import { acceptOrder } from "@/lib/fulfillment";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { store } = await requireSeller();
    const { id } = await ctx.params;
    await acceptOrder(store.id, id);
    return Response.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
