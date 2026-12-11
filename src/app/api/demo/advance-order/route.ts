import { z } from "zod";
import { requireUser } from "@/lib/session";
import { demoAdvance, demoStepSchema } from "@/lib/fulfillment";
import { isDemoMode } from "@/lib/demo";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ orderId: z.uuid("ID pesanan tidak valid"), step: demoStepSchema });

export async function POST(req: Request) {
  if (!isDemoMode()) return Response.json({ code: "NOT_FOUND", message: "Tidak ditemukan" }, { status: 404 });
  try {
    const user = await requireUser();
    const body = bodySchema.parse(await req.json().catch(() => ({})));
    return Response.json(await demoAdvance(user.id, body.orderId, body.step));
  } catch (e) {
    return toResponse(e);
  }
}
