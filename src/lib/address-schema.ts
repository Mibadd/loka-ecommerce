import { z } from "zod";
import { PROVINCES } from "@/lib/regions";

export const addressSchema = z.object({
  label: z.string().trim().min(1).max(40),
  recipientName: z.string().trim().min(2).max(80),
  phone: z.string().regex(/^(\+62|0)8\d{7,12}$/, "Nomor telepon tidak valid"),
  province: z.string().refine((p) => PROVINCES.includes(p), "Provinsi tidak valid"),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  postalCode: z.string().regex(/^\d{5}$/, "Kode pos harus 5 digit"),
  fullAddress: z.string().trim().min(5).max(300),
  isDefault: z.boolean().optional(),
});
export const addressPatchSchema = addressSchema.partial();

export type AddressInput = z.input<typeof addressSchema>;
