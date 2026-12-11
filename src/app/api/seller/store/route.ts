import { requireUser } from "@/lib/session";
import { requireSeller } from "@/lib/seller-session";
import { openStore, updateStoreSettings } from "@/lib/stores";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    return Response.json(await openStore(user.id, body), { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const { store } = await requireSeller();
    const body = await req.json().catch(() => ({}));
    return Response.json(await updateStoreSettings(store.id, body));
  } catch (e) {
    return toResponse(e);
  }
}
