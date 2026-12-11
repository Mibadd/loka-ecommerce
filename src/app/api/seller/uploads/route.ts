import { z } from "zod";
import { requireSeller } from "@/lib/seller-session";
import { saveImage } from "@/lib/storage";
import { AppError, toResponse } from "@/lib/errors";

export const runtime = "nodejs";

const purposeSchema = z.enum(["product", "store-logo", "store-banner"], {
  message: "Tujuan unggahan tidak valid",
});

export async function POST(req: Request) {
  try {
    await requireSeller();
    const form = await req.formData();
    const purpose = purposeSchema.parse(form.get("purpose"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "File gambar wajib diisi", 422);
    const bytes = new Uint8Array(await file.arrayBuffer());
    return Response.json(await saveImage(bytes, purpose));
  } catch (e) {
    return toResponse(e);
  }
}
