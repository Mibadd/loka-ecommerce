import { requireUser } from "@/lib/session";
import { createAddress, listAddresses } from "@/lib/addresses";
import { toResponse } from "@/lib/errors";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await listAddresses(user.id));
  } catch (e) {
    return toResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    return Response.json(await createAddress(user.id, body), { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}
