import { z } from "zod";
import { requireSeller } from "@/lib/seller-session";
import { setProductStatus } from "@/lib/seller-products";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"], { message: "Status tidak valid" }) });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { store } = await requireSeller();
    const { id } = await ctx.params;
    const body = bodySchema.parse(await req.json().catch(() => ({})));
    await setProductStatus(store.id, id, body.status);
    return Response.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
