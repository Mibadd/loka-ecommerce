import { requireUser } from "@/lib/session";
import { createReview } from "@/lib/reviews";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => null);
    const r = await createReview(user.id, body);
    return Response.json(r, { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}
