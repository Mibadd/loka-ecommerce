import { requireSeller } from "@/lib/seller-session";
import { listSellerOrders, parseSellerOrderTab } from "@/lib/seller-orders";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { store } = await requireSeller();
    const tab = parseSellerOrderTab(new URL(req.url).searchParams.get("tab") ?? undefined);
    return Response.json(await listSellerOrders(store.id, tab));
  } catch (e) {
    return toResponse(e);
  }
}
