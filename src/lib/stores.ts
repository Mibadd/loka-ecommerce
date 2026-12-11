import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { isAllowedImageUrl } from "@/lib/storage";
import { BANKS, name, city, description, province, slugify, openStoreSchema } from "@/lib/store-schema";
import type { SellerStore } from "@/lib/seller-session";

const CODE_CYCLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export { BANKS, slugify, openStoreSchema };

/** JSON-safe store shape for API responses (the Prisma row carries a BigInt wallet balance). */
export function toStoreDto(s: SellerStore) {
  return {
    id: s.id,
    slug: s.slug,
    code: s.code,
    name: s.name,
    description: s.description,
    province: s.province,
    city: s.city,
    operatingHours: s.operatingHours,
    logoUrl: s.logoUrl,
    bannerUrl: s.bannerUrl,
    bankName: s.bankName,
    bankAccountNumber: s.bankAccountNumber,
    bankAccountName: s.bankAccountName,
  };
}

/** 3 uppercase chars: initials of the first three words, padded with the following letters of the name. */
export function generateStoreCode(name: string, taken: Set<string>): string {
  const words = name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const initials = words.slice(0, 3).map((w) => w[0]);
  const rest = words.join("").split("");
  let base = initials.join("");
  // Pad from the remaining letters (those after each initial), then from the whole name.
  const pool = [...words.flatMap((w) => w.slice(1).split("")), ...rest];
  for (const ch of pool) {
    if (base.length >= 3) break;
    base += ch;
  }
  base = base.padEnd(3, "X").slice(0, 3);
  if (!taken.has(base)) return base;
  const chars = base.split("");
  for (const second of [chars[1], ...CODE_CYCLE.split("")]) {
    for (const last of CODE_CYCLE) {
      const candidate = chars[0] + second + last;
      if (!taken.has(candidate)) return candidate;
    }
  }
  throw new AppError("CODE_EXHAUSTED", "Kode toko tidak tersedia", 409);
}

const imageUrl = z
  .string()
  .refine(isAllowedImageUrl, "Alamat gambar tidak valid")
  .nullable();

const BANK_MSG = "Lengkapi semua data rekening bank";

export const storeSettingsSchema = z
  .object({
    name,
    description: description.nullable(),
    province,
    city,
    operatingHours: z.string().trim().max(100, "Jam operasional maksimal 100 karakter").nullable(),
    logoUrl: imageUrl,
    bannerUrl: imageUrl,
    bankName: z.enum(BANKS, { message: "Pilih bank yang valid" }).nullable(),
    bankAccountNumber: z.string().regex(/^\d{6,20}$/, "Nomor rekening harus 6-20 digit angka").nullable(),
    bankAccountName: z.string().trim().min(2, "Nama pemilik rekening minimal 2 karakter").max(60, "Nama pemilik rekening maksimal 60 karakter").nullable(),
  })
  .superRefine((v, ctx) => {
    const filled = [v.bankName, v.bankAccountNumber, v.bankAccountName].filter((x) => x !== null).length;
    if (filled !== 0 && filled !== 3) {
      ctx.addIssue({ code: "custom", message: BANK_MSG, path: ["bankName"] });
    }
  });

export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;

export async function openStore(userId: string, input: unknown): Promise<SellerStore> {
  const data = openStoreSchema.parse(input);
  if (await prisma.store.findUnique({ where: { ownerId: userId }, select: { id: true } })) {
    throw new AppError("ALREADY_SELLER", "Kamu sudah punya toko", 409);
  }
  if (await prisma.store.findUnique({ where: { slug: data.slug }, select: { id: true } })) {
    throw new AppError("SLUG_TAKEN", "Alamat toko sudah dipakai", 409);
  }
  // Codes can race with another opening store; a P2002 on `code` retries with a fresh set.
  for (let attempt = 0; ; attempt++) {
    const taken = new Set((await prisma.store.findMany({ select: { code: true } })).map((s) => s.code));
    const code = generateStoreCode(data.name, taken);
    try {
      return await prisma.$transaction(async (tx) => {
        const store = await tx.store.create({
          data: {
            ownerId: userId,
            slug: data.slug,
            code,
            name: data.name,
            tier: "REGULAR",
            province: data.province,
            city: data.city,
            description: data.description || null,
          },
        });
        await tx.user.update({ where: { id: userId }, data: { role: "SELLER" } });
        return store;
      });
    } catch (e) {
      const err = e as { code?: string; meta?: { target?: string[] | string } };
      if (err.code === "P2002") {
        const target = String(err.meta?.target ?? "");
        if (target.includes("slug")) throw new AppError("SLUG_TAKEN", "Alamat toko sudah dipakai", 409);
        if (target.includes("owner")) throw new AppError("ALREADY_SELLER", "Kamu sudah punya toko", 409);
        if (attempt < 3) continue;
      }
      throw e;
    }
  }
}

export async function updateStoreSettings(storeId: string, input: unknown): Promise<SellerStore> {
  const data = storeSettingsSchema.parse(input);
  return prisma.store.update({
    where: { id: storeId },
    data: { ...data, description: data.description || null, operatingHours: data.operatingHours || null },
  });
}
