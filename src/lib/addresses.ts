import { z } from "zod";
import type { Address } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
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

export async function listAddresses(userId: string): Promise<Address[]> {
  return prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
}

async function findOwned(userId: string, id: string) {
  // Non-uuid ids would make Prisma throw; treat them as not found.
  const ok = z.uuid().safeParse(id).success;
  const a = ok ? await prisma.address.findFirst({ where: { id, userId } }) : null;
  if (!a) throw new AppError("NOT_FOUND", "Alamat tidak ditemukan", 404);
  return a;
}

export async function createAddress(userId: string, input: AddressInput): Promise<Address> {
  const data = addressSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { userId } });
    const isDefault = count === 0 ? true : !!data.isDefault;
    if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
    return tx.address.create({ data: { ...data, isDefault, userId } });
  });
}

export async function updateAddress(userId: string, id: string, input: Partial<AddressInput>): Promise<Address> {
  const data = addressPatchSchema.parse(input);
  const current = await findOwned(userId, id);
  return prisma.$transaction(async (tx) => {
    const { isDefault, ...rest } = data;
    if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true, id: { not: id } }, data: { isDefault: false } });
    // The default cannot be unset directly; make another address default instead.
    return tx.address.update({ where: { id }, data: { ...rest, ...(isDefault ? { isDefault: true } : {}) } });
  });
}

export async function deleteAddress(userId: string, id: string): Promise<void> {
  const current = await findOwned(userId, id);
  await prisma.$transaction(async (tx) => {
    await tx.address.delete({ where: { id } });
    if (current.isDefault) {
      const next = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}
