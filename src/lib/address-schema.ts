import { z } from "zod";
import { PROVINCES } from "@/lib/regions";

const max = (n: number) => `Maksimal ${n} karakter`;
/** Trimmed text with Indonesian messages for missing / too short / too long. */
const text = (field: string, minLen: number, maxLen: number) =>
  z
    .string({ error: `${field} wajib diisi` })
    .trim()
    .min(minLen, minLen === 1 ? `${field} wajib diisi` : `${field} minimal ${minLen} karakter`)
    .max(maxLen, max(maxLen));

export const addressSchema = z.object({
  label: text("Label alamat", 1, 40),
  recipientName: text("Nama penerima", 2, 80),
  phone: z.string({ error: "Nomor telepon wajib diisi" }).regex(/^(\+62|0)8\d{7,12}$/, "Nomor telepon tidak valid"),
  province: z.string({ error: "Provinsi wajib dipilih" }).refine((p) => PROVINCES.includes(p), "Provinsi tidak valid"),
  city: text("Kota/kabupaten", 2, 80),
  district: text("Kecamatan", 2, 80),
  postalCode: z.string({ error: "Kode pos wajib diisi" }).regex(/^\d{5}$/, "Kode pos harus 5 digit"),
  fullAddress: text("Alamat lengkap", 5, 300),
  isDefault: z.boolean({ error: "Nilai alamat utama tidak valid" }).optional(),
});
export const addressPatchSchema = addressSchema.partial();

export type AddressInput = z.input<typeof addressSchema>;
