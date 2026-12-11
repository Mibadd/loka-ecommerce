import { requireUser } from "@/lib/session";
import { confirmReceived } from "@/lib/fulfillment";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    await confirmReceived(user.id, id);
    return Response.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
