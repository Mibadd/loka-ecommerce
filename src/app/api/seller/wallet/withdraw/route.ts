import { z } from "zod";
import { requireSeller } from "@/lib/seller-session";
import { withdraw } from "@/lib/wallet";
import { toResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  amount: z.number({ message: "Nominal penarikan tidak valid" }).int("Nominal penarikan harus bilangan bulat"),
});

export async function POST(req: Request) {
  try {
    const { store } = await requireSeller();
    const body = bodySchema.parse(await req.json().catch(() => ({})));
    return Response.json(await withdraw(store.id, body.amount), { status: 201 });
  } catch (e) {
    return toResponse(e);
  }
}
