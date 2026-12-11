import { requireUser } from "@/lib/session";
import { refreshPaymentFromGateway } from "@/lib/payments";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await params;
    return Response.json(await refreshPaymentFromGateway(user.id, id));
  } catch (e) {
    return toResponse(e);
  }
}
