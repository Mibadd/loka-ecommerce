import { z } from "zod";
import { requireSeller } from "@/lib/seller-session";
import { createProduct, listSellerProducts } from "@/lib/seller-products";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tabSchema = z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]).catch("ACTIVE");

export async function GET(req: Request) {
  try {
    const { store } = await requireSeller();
    const tab = tabSchema.parse(new URL(req.url).searchParams.get("status") ?? "ACTIVE");
    return Response.json(await listSellerProducts(store.id, tab));
  } catch (e) {
    return toResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const { store } = await requireSeller();
    const body = await req.json().catch(() => ({}));
    return Response.json(await createProduct(store.id, body), { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}
