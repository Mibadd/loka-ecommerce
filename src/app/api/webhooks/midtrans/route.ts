import { applyPaymentNotification, logInvalidWebhookPayload } from "@/lib/payments";
import type { MidtransNotification } from "@/lib/midtrans/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

// Midtrans HTTP notification. Always answers JSON `{ result }` with the matching status.
export async function POST(req: Request) {
  try {
    const text = await req.text();
    const parsed = parse(text);
    const body = parsed.ok ? parsed.value : undefined;
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      await logInvalidWebhookPayload(parsed.ok ? parsed.value : text);
      return Response.json({ result: "invalid_payload" }, { status: 400 });
    }
    const { httpStatus, result } = await applyPaymentNotification(body as MidtransNotification);
    return Response.json({ result }, { status: httpStatus });
  } catch (e) {
    console.error("[webhook] midtrans notification failed", e);
    return Response.json({ result: "error" }, { status: 500 });
  }
}
