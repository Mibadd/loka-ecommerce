import { z } from "zod";
import { requireUser } from "@/lib/session";
import { setStoreSelection } from "@/lib/cart";
import { toResponse } from "@/lib/errors";

type Ctx = { params: Promise<{ storeId: string }> };
const schema = z.object({ isSelected: z.boolean() });

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { storeId } = await params;
    const body = schema.parse(await req.json().catch(() => ({})));
    return Response.json(await setStoreSelection(user.id, storeId, body.isSelected));
  } catch (e) {
    return toResponse(e);
  }
}
