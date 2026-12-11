import { createHash, timingSafeEqual } from "node:crypto";
import { expireOverduePayments } from "@/lib/jobs/expire-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

async function handle(req: Request) {
  if (!authorized(req)) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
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
