import { applyPaymentNotification } from "@/lib/payments";
import type { MidtransNotification } from "@/lib/midtrans/types";

// Midtrans HTTP notification. Always answers JSON `{ result }` with the matching status.
export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ result: "invalid_payload" }, { status: 400 });
  }
  try {
    const { httpStatus, result } = await applyPaymentNotification(body as MidtransNotification);
    return Response.json({ result }, { status: httpStatus });
  } catch (e) {
    console.error("[webhook] midtrans notification failed", e);
    return Response.json({ result: "error" }, { status: 500 });
  }
}
