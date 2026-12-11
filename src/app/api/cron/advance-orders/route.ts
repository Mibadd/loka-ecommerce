import { verifyCronRequest } from "@/lib/jobs/cron-auth";
import { advanceDueOrders } from "@/lib/jobs/advance-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  if (!verifyCronRequest(req)) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
  try {
    return Response.json({ advanced: await advanceDueOrders() });
  } catch (e) {
    console.error("[cron] advance-orders failed", e);
    return Response.json({ code: "INTERNAL" }, { status: 500 });
  }
}

// Vercel Cron sends GET; POST is accepted for manual triggers.
export const GET = handle;
export const POST = handle;
