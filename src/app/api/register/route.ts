import { registerUser } from "@/lib/users";
import { toResponse } from "@/lib/errors";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const user = await registerUser(body);
    return Response.json(user, { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}
