import { requireUser } from "@/lib/session";
import { getPaymentForUser } from "@/lib/payments";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    return Response.json(await getPaymentForUser(user.id, id));
  } catch (e) {
    return toResponse(e);
  }
}
