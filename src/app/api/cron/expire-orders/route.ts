import { verifyCronRequest } from "@/lib/jobs/cron-auth";
import { expireOverduePayments } from "@/lib/jobs/expire-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  if (!verifyCronRequest(req)) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
  try {
    return Response.json({ expired: await expireOverduePayments() });
  } catch (e) {
    console.error("[cron] expire-orders failed", e);
    return Response.json({ code: "INTERNAL" }, { status: 500 });
  }
}

// Vercel Cron sends GET; POST is accepted for manual triggers.
export const GET = handle;
export const POST = handle;
