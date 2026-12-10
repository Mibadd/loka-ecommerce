import { z } from "zod";
import { requireUser } from "@/lib/session";
import { removeCartItem, updateCartItem } from "@/lib/cart";
import { toResponse } from "@/lib/errors";

type Ctx = { params: Promise<{ id: string }> };
const patchSchema = z.object({ quantity: z.number().int().optional(), isSelected: z.boolean().optional() });

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = patchSchema.parse(await req.json().catch(() => ({})));
    return Response.json(await updateCartItem(user.id, id, body));
  } catch (e) {
    return toResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    return Response.json(await removeCartItem(user.id, id));
  } catch (e) {
    return toResponse(e);
  }
}
