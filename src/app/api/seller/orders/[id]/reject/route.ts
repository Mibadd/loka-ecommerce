import { requireSeller } from "@/lib/seller-session";
import { rejectOrder } from "@/lib/fulfillment";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { store } = await requireSeller();
    const { id } = await ctx.params;
    await rejectOrder(store.id, id, await req.json().catch(() => ({})));
    return Response.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
