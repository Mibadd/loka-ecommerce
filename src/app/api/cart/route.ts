import { z } from "zod";
import { requireUser } from "@/lib/session";
import { addToCart, getCart } from "@/lib/cart";
import { toResponse } from "@/lib/errors";

const addSchema = z.object({ variantId: z.string(), quantity: z.number().int().min(1) });

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await getCart(user.id));
  } catch (e) {
    return toResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = addSchema.parse(await req.json().catch(() => ({})));
    return Response.json(await addToCart(user.id, body.variantId, body.quantity));
  } catch (e) {
    return toResponse(e);
  }
}
