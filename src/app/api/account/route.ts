import { requireUser } from "@/lib/session";
import { updateProfile } from "@/lib/users";
import { toResponse } from "@/lib/errors";

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    return Response.json(await updateProfile(user.id, body));
  } catch (e) {
    return toResponse(e);
  }
}
