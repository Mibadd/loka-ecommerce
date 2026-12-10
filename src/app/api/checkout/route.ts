import { requireUser } from "@/lib/session";
import { checkoutInputSchema, createCheckout } from "@/lib/checkout";
import { toResponse } from "@/lib/errors";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = checkoutInputSchema.parse(await req.json().catch(() => ({})));
    return Response.json(await createCheckout(user.id, input));
  } catch (e) {
    return toResponse(e);
  }
}
