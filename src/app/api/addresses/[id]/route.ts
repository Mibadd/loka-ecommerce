import { requireUser } from "@/lib/session";
import { deleteAddress, updateAddress } from "@/lib/addresses";
import { toResponse } from "@/lib/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    return Response.json(await updateAddress(user.id, id, body));
  } catch (e) {
    return toResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    await deleteAddress(user.id, id);
    return Response.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
