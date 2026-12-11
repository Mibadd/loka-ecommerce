import { z } from "zod";
import { requireUser } from "@/lib/session";
import { simulatePayment } from "@/lib/payments";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  paymentId: z.string().min(1),
  outcome: z.enum(["settlement", "expire"]),
});

// Dev-only "Sandbox Helper": signs a notification locally and runs it through the webhook path.
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ code: "NOT_FOUND", message: "Tidak ditemukan" }, { status: 404 });
  }
  try {
    const user = await requireUser();
    const { paymentId, outcome } = bodySchema.parse(await req.json().catch(() => ({})));
    return Response.json(await simulatePayment(user.id, paymentId, outcome));
  } catch (e) {
    return toResponse(e);
  }
}
