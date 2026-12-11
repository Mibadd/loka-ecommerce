import { z } from "zod";
import { PROVINCES } from "@/lib/regions";

/** Client-safe store rules (no database or file-system imports). */
export const BANKS = ["BCA", "BNI", "BRI", "Mandiri", "CIMB Niaga", "Permata", "BSI", "Bank Jago", "SeaBank"] as const;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export const province = z.string().refine((p) => PROVINCES.includes(p), "Pilih provinsi yang valid");
export const name = z.string().trim().min(3, "Nama toko minimal 3 karakter").max(40, "Nama toko maksimal 40 karakter");
export const city = z.string().trim().min(2, "Kota minimal 2 karakter").max(60, "Kota maksimal 60 karakter");
export const description = z.string().trim().max(500, "Deskripsi maksimal 500 karakter");

export const openStoreSchema = z.object({
  name,
  slug: z
    .string()
    .trim()
    .min(3, "Alamat toko minimal 3 karakter")
    .max(40, "Alamat toko maksimal 40 karakter")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Alamat toko hanya boleh huruf kecil, angka, dan tanda hubung"),
  province,
  city,
  description: description.optional(),
});

