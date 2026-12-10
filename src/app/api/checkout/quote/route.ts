import { requireUser } from "@/lib/session";
import { buildCheckoutQuote, quoteInputSchema } from "@/lib/checkout";
import { toResponse } from "@/lib/errors";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = quoteInputSchema.parse(await req.json().catch(() => ({})));
    return Response.json(await buildCheckoutQuote(user.id, input));
  } catch (e) {
    return toResponse(e);
  }
}
