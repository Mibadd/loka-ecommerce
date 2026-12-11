import { readFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";

type SeedVariant = { sku: string; color: string; size: string; stock: number; price: number };
type SeedProduct = {
  slug: string;
  name: string;
  store_slug: string;
  category_slug: string;
  price: number;
  compare_at_price: number | null;
  weight_gram: number;
  rating: number;
  sold_count: number;
  image: string;
  description: string;
  variants: SeedVariant[];
};
type SeedCatalog = {
  stores: { slug: string; name: string; tier: "REGULAR" | "POWER_MERCHANT" | "OFFICIAL_STORE"; city: string; rating: number; description: string }[];
  categories: { slug: string; name: string; icon: string }[];
  products: SeedProduct[];
  vouchers: {
    code: string;
    type: "PERCENTAGE" | "FIXED" | "SHIPPING_FIXED";
    value: number;
    max_discount: number | null;
    min_purchase: number;
    scope: "PLATFORM" | "STORE";
    store_slug?: string;
  }[];
};

const SEED_PASSWORD = "loka12345";

// Per-store extras that are not in catalog-seed.json.
type StoreMeta = {
  code: string;
  province: string;
  ownerEmail: string;
  ownerName: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
};
const STORE_META: Record<string, StoreMeta> = {
  "loka-essentials-official": { code: "LKE", province: "DKI Jakarta", ownerEmail: "essentials@loka.id", ownerName: "Penjual LOKA Essentials", bankName: "BCA", bankAccountNumber: "1234567890", bankAccountName: "PT Loka Essentials" },
  "karya-denim-studio": { code: "KDU", province: "Jawa Barat", ownerEmail: "karya@loka.id", ownerName: "Penjual Karya Denim", bankName: "Mandiri", bankAccountNumber: "1370012345678", bankAccountName: "Karya Denim Studio" },
  "ruang-carry-goods": { code: "RCL", province: "Banten", ownerEmail: "ruang@loka.id", ownerName: "Penjual Ruang Carry", bankName: "BNI", bankAccountNumber: "0987654321", bankAccountName: "Ruang Carry Goods" },
};

const BASE_CREATED_AT = Date.UTC(2026, 0, 1, 0, 0, 0);
const HOUR_MS = 60 * 60 * 1000;

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  const catalog: SeedCatalog = JSON.parse(
    readFileSync(path.join(process.cwd(), "prisma", "catalog-seed.json"), "utf8"),
  );

  // Hash once (cost 12) and reuse for every account to keep reseeding fast.
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);

  const upsertUser = (email: string, fullName: string, role: "BUYER" | "SELLER" | "ADMIN", phone: string) =>
    prisma.user.upsert({
      where: { email },
      update: { fullName, role, passwordHash },
      create: { email, fullName, role, phone, passwordHash },
    });

  const buyer = await upsertUser("buyer@loka.id", "Budi Santoso", "BUYER", "081234567890");
  await upsertUser("admin@loka.id", "Admin LOKA", "ADMIN", "081200000000");

  const hasAddress = await prisma.address.count({ where: { userId: buyer.id } });
  if (hasAddress === 0) {
    await prisma.address.create({
      data: {
        userId: buyer.id,
        label: "Rumah",
        recipientName: "Budi Santoso",
        phone: "081234567890",
        province: "DKI Jakarta",
        city: "Jakarta Barat",
        district: "Kebon Jeruk",
        postalCode: "11530",
        fullAddress: "Jl. Panjang No. 12",
        isDefault: true,
      },
    });
  }

  const storeIds = new Map<string, string>();
  for (const s of catalog.stores) {
    const meta = STORE_META[s.slug];
    if (!meta) throw new Error(`No seed metadata for store ${s.slug}`);
    const owner = await upsertUser(meta.ownerEmail, meta.ownerName, "SELLER", "081200000001");
    const data = {
      ownerId: owner.id,
      name: s.name,
      code: meta.code,
      tier: s.tier,
      city: s.city,
      province: meta.province,
      description: s.description,
      bankName: meta.bankName,
      bankAccountNumber: meta.bankAccountNumber,
      bankAccountName: meta.bankAccountName,
    };
    const store = await prisma.store.upsert({
      where: { slug: s.slug },
      // Live activity (rating) is only set on first creation; re-seeding must not reset it.
      update: data,
      create: { slug: s.slug, ...data, ratingAvg: s.rating, walletBalance: 0 },
    });
    storeIds.set(s.slug, store.id);
  }

  const categoryIds = new Map<string, string>();
  for (const c of catalog.categories) {
    const cat = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, icon: c.icon, parentId: null },
      create: { slug: c.slug, name: c.name, icon: c.icon, parentId: null },
    });
    categoryIds.set(c.slug, cat.id);
  }

  for (const [i, p] of catalog.products.entries()) {
    const storeId = storeIds.get(p.store_slug);
    const categoryId = categoryIds.get(p.category_slug);
    if (!storeId || !categoryId) throw new Error(`Unknown store/category for product ${p.slug}`);

    const data = {
      storeId,
      categoryId,
      name: p.name,
      description: p.description,
      basePrice: p.price,
      compareAtPrice: p.compare_at_price,
      weightGram: p.weight_gram,
      // Later products are newer, so "Terbaru" ordering is deterministic.
      createdAt: new Date(BASE_CREATED_AT + i * HOUR_MS),
    };
    const existed = (await prisma.product.findUnique({ where: { slug: p.slug }, select: { id: true } })) !== null;
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      update: data,
      // Live activity (sales, ratings, status) is only set on first creation; re-seeding must not reset it.
      create: {
        slug: p.slug,
        ...data,
        status: "ACTIVE",
        ratingAvg: p.rating,
        soldCount: p.sold_count,
        ratingCount: Math.round(p.sold_count * 0.3),
      },
    });

    for (const v of p.variants) {
      const vdata = { productId: product.id, color: v.color, size: v.size, price: v.price, stock: v.stock };
      await prisma.productVariant.upsert({
        where: { sku: v.sku },
        update: vdata,
        create: { sku: v.sku, ...vdata, isActive: true },
      });
    }

    const url = "/" + p.image.replace(/^\/+/, "");
    if (!existed) {
      await prisma.productImage.create({
        data: { productId: product.id, url, sortOrder: 0, isPrimary: true },
      });
    }
  }

  for (const v of catalog.vouchers) {
    const storeId = v.store_slug ? storeIds.get(v.store_slug) : undefined;
    if (v.store_slug && !storeId) throw new Error(`Unknown store for voucher ${v.code}`);
    const data = {
      storeId: storeId ?? null,
      scope: v.scope,
      discountType: v.type,
      discountValue: v.value,
      maxDiscount: v.max_discount,
      minPurchase: v.min_purchase,
      quota: 1000,
      isActive: true,
    };
    await prisma.voucher.upsert({
      where: { code: v.code },
      update: data,
      create: { code: v.code, ...data },
    });
  }
}
