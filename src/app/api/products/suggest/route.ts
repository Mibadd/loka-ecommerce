import { NextResponse } from "next/server";
import { suggestProducts } from "@/lib/catalog";

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    const items = await suggestProducts(q.slice(0, 80), 6);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ items: [] });
  }
}
