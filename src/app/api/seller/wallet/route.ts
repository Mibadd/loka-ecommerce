import { requireSeller } from "@/lib/seller-session";
import { getWalletSummary, listLedger } from "@/lib/wallet";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { store } = await requireSeller();
    const raw = Number(new URL(req.url).searchParams.get("page") ?? "1");
    const page = Number.isInteger(raw) && raw >= 1 ? raw : 1;
    const [summary, ledger] = await Promise.all([getWalletSummary(store.id), listLedger(store.id, page)]);
    return Response.json({ summary, ledger });
  } catch (e) {
    return toResponse(e);
  }
}
