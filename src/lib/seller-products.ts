import { Prisma, type ProductStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { isAllowedImageUrl } from "@/lib/storage";
import { slugify } from "@/lib/store-schema";

export type SellerProductStatusTab = "ACTIVE" | "DRAFT" | "ARCHIVED";

const notFound = () => new AppError("NOT_FOUND", "Produk tidak ditemukan", 404);
const uuidSchema = z.uuid();

const optionLabel = (max: number, label: string) =>
  z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`).nullable();

export const variantInputSchema = z
  .object({
    id: z.uuid("Varian tidak valid").optional(),
    color: optionLabel(30, "Warna"),
    size: optionLabel(20, "Ukuran"),
    price: z.number().int("Harga harus bilangan bulat").min(1_000, "Harga minimal Rp1.000").max(100_000_000, "Harga maksimal Rp100.000.000"),
    stock: z.number().int("Stok harus bilangan bulat").min(0, "Stok tidak boleh negatif").max(100_000, "Stok maksimal 100.000"),
    stockSeen: z.number().int().min(0).optional(),
    sku: z.string().regex(/^[A-Z0-9-]{3,40}$/, "SKU hanya boleh huruf kapital, angka, dan tanda hubung (3-40 karakter)").optional(),
    isActive: z.boolean(),
  })
  .refine((v) => v.id === undefined || v.stockSeen !== undefined, {
    message: "Stok terakhir yang dilihat wajib diisi",
    path: ["stockSeen"],
  });

const imageSchema = z.object({
  url: z.string().refine(isAllowedImageUrl, "Alamat gambar tidak valid"),
  isPrimary: z.boolean(),
});

export const productInputSchema = z
  .object({
    name: z.string().trim().min(3, "Nama produk minimal 3 karakter").max(120, "Nama produk maksimal 120 karakter"),
    categoryId: z.uuid("Pilih kategori yang valid"),
    description: z.string().trim().max(2000, "Deskripsi maksimal 2000 karakter").optional(),
    weightGram: z.number().int("Berat harus bilangan bulat").min(1, "Berat minimal 1 gram").max(30_000, "Berat maksimal 30.000 gram"),
    compareAtPrice: z.number().int("Harga coret harus bilangan bulat").nullable(),
    status: z.enum(["ACTIVE", "DRAFT"], { message: "Status tidak valid" }),
    images: z
      .array(imageSchema)
      .min(1, "Minimal 1 foto produk")
      .max(8, "Maksimal 8 foto produk")
      .refine((a) => a.filter((i) => i.isPrimary).length === 1, "Pilih tepat satu foto utama"),
    variants: z.array(variantInputSchema).min(1, "Minimal 1 varian").max(50, "Maksimal 50 varian"),
  })
  .superRefine((v, ctx) => {
    const ids = new Set<string>();
    v.variants.forEach((x, i) => {
      if (x.id === undefined) return;
      if (ids.has(x.id)) ctx.addIssue({ code: "custom", message: "Varian duplikat", path: ["variants", i, "id"] });
      ids.add(x.id);
    });
    const seen = new Set<string>();
    v.variants.forEach((x, i) => {
      const key = `${x.color ?? ""}\u0000${x.size ?? ""}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", message: "Kombinasi warna dan ukuran sudah dipakai", path: ["variants", i, "size"] });
      }
      seen.add(key);
    });
    const active = v.variants.filter((x) => x.isActive);
    if (v.status === "ACTIVE" && active.length === 0) {
      ctx.addIssue({ code: "custom", message: "Produk aktif butuh minimal satu varian aktif", path: ["variants"] });
    }
    if (v.compareAtPrice !== null) {
      const pool = active.length > 0 ? active : v.variants;
      const max = Math.max(...pool.map((x) => x.price));
      if (v.compareAtPrice <= max) {
        ctx.addIssue({ code: "custom", message: "Harga coret harus lebih tinggi dari harga jual", path: ["compareAtPrice"] });
      }
    }
  });

export type ProductInput = z.infer<typeof productInputSchema>;

export type SellerProductRow = {
  id: string;
  slug: string;
  name: string;
  status: ProductStatus;
  imageUrl: string | null;
  minPrice: number;
  maxPrice: number;
  totalStock: number;
  soldCount: number;
};

export type SellerProductForm = Omit<ProductInput, "description" | "variants"> & {
  id: string;
  slug: string;
  /** Real product status; `status` is limited to what the form can submit. */
  productStatus: ProductStatus;
  description: string;
  variants: (Omit<ProductInput["variants"][number], "id" | "stockSeen" | "sku"> & {
    id: string;
    stockSeen: number;
    sku: string;
  })[];
};

type Tx = Prisma.TransactionClient;

const minPriceOf = (vs: { price: number; isActive: boolean }[]) => {
  const active = vs.filter((v) => v.isActive);
  return Math.min(...(active.length > 0 ? active : vs).map((v) => v.price));
};

async function findOwned(tx: Tx, storeId: string, productId: string) {
  if (!uuidSchema.safeParse(productId).success) throw notFound();
  const p = await tx.product.findFirst({ where: { id: productId, storeId } });
  if (!p) throw notFound();
  return p;
}

async function assertCategory(tx: Tx, categoryId: string) {
  if (!(await tx.category.findUnique({ where: { id: categoryId }, select: { id: true } }))) {
    throw new AppError("VALIDATION_ERROR", "Kategori tidak ditemukan", 422);
  }
}

async function freeSlug(tx: Tx, name: string): Promise<string> {
  const base = slugify(name) || "produk";
  let slug = base;
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  while (await tx.product.findUnique({ where: { slug }, select: { id: true } })) {
    const suffix = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    slug = `${base}-${suffix}`;
  }
  return slug;
}

/** Next free `${code}-NNNN` numbers for a store; serialised per store with an advisory lock. */
async function nextSkus(tx: Tx, storeId: string, count: number): Promise<string[]> {
  if (count === 0) return [];
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"sku:" + storeId}))`;
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { code: true } });
  const rows = await tx.productVariant.findMany({
    where: { product: { storeId }, sku: { startsWith: `${store.code}-` } },
    select: { sku: true },
  });
  const re = new RegExp(`^${store.code}-(\\d+)$`);
  let max = 0;
  for (const r of rows) {
    const m = re.exec(r.sku);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return Array.from({ length: count }, (_, i) => `${store.code}-${String(max + i + 1).padStart(4, "0")}`);
}

const skuTaken = () => new AppError("SKU_TAKEN", "SKU sudah dipakai produk lain", 409);

const uniqueTarget = (e: unknown): "sku" | "slug" | null => {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") return null;
  const t = e.meta?.target;
  const text = Array.isArray(t) ? t.join(",") : String(t ?? "");
  if (text.includes("sku")) return "sku";
  if (text.includes("slug")) return "slug";
  return null;
};

export async function createProduct(storeId: string, input: unknown): Promise<{ id: string; slug: string }> {
  const data = productInputSchema.parse(input);
  if (data.variants.some((v) => v.id !== undefined)) {
    throw new AppError("VALIDATION_ERROR", "Varian baru tidak boleh punya id", 422);
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await createOnce(storeId, data);
    } catch (e) {
      const target = uniqueTarget(e);
      if (target === "sku") throw skuTaken();
      if (target === "slug" && attempt < 2) continue;
      throw e;
    }
  }
}

async function createOnce(storeId: string, data: ProductInput): Promise<{ id: string; slug: string }> {
  {
    return await prisma.$transaction(async (tx) => {
      await assertCategory(tx, data.categoryId);
      const slug = await freeSlug(tx, data.name);
      const missing = data.variants.filter((v) => !v.sku).length;
      const auto = await nextSkus(tx, storeId, missing);
      const product = await tx.product.create({
        data: {
          storeId,
          categoryId: data.categoryId,
          slug,
          name: data.name,
          description: data.description || null,
          basePrice: minPriceOf(data.variants),
          compareAtPrice: data.compareAtPrice,
          weightGram: data.weightGram,
          status: data.status,
          images: {
            create: data.images.map((im, i) => ({ url: im.url, isPrimary: im.isPrimary, sortOrder: i })),
          },
          variants: {
            create: data.variants.map((v) => ({
              sku: v.sku ?? auto.shift()!,
              color: v.color,
              size: v.size,
              price: v.price,
              stock: v.stock,
              isActive: v.isActive,
            })),
          },
        },
        select: { id: true, slug: true },
      });
      return product;
    });
  }
}

export async function updateProduct(
  storeId: string,
  productId: string,
  input: unknown,
): Promise<{ id: string; slug: string }> {
  const data = productInputSchema.parse(input);
  try {
    return await prisma.$transaction(async (tx) => {
      const product = await findOwned(tx, storeId, productId);
      if (product.status === "BANNED" && data.status === "ACTIVE") {
        throw new AppError("PRODUCT_BANNED", "Produk ini diblokir admin", 403);
      }
      await assertCategory(tx, data.categoryId);

      // Lock every existing variant (kept and omitted) in ascending id order before counting
      // references, so a concurrent checkout/add-to-cart cannot slip in between count and delete.
      await tx.$queryRaw`SELECT id FROM product_variants WHERE product_id = ${productId}::uuid ORDER BY id FOR UPDATE`;
      const existing = await tx.productVariant.findMany({
        where: { productId },
        orderBy: { id: "asc" },
        include: { _count: { select: { orderItems: true, cartItems: true } } },
      });
      const existingIds = new Set(existing.map((v) => v.id));
      for (const v of data.variants) {
        if (v.id !== undefined && !existingIds.has(v.id)) {
          throw new AppError("NOT_FOUND", "Varian tidak ditemukan", 404);
        }
      }

      // Pairs must stay unique across submitted rows and omitted rows kept for their history.
      const keepIds = new Set(data.variants.flatMap((v) => (v.id ? [v.id] : [])));
      const pairOf = (v: { color: string | null; size: string | null }) => `${v.color ?? ""}\u0000${v.size ?? ""}`;
      const pairs = new Set(data.variants.map(pairOf));
      for (const v of existing) {
        if (keepIds.has(v.id) || (v._count.orderItems === 0 && v._count.cartItems === 0)) continue;
        if (pairs.has(pairOf(v))) {
          throw new AppError("VALIDATION_ERROR", "Kombinasi warna dan ukuran sudah ada pada varian lain", 422);
        }
        pairs.add(pairOf(v));
      }

      // Omitted variants: delete when unreferenced, otherwise just switch them off.
      const keep = new Set(data.variants.flatMap((v) => (v.id ? [v.id] : [])));
      for (const v of existing) {
        if (keep.has(v.id)) continue;
        if (v._count.orderItems === 0 && v._count.cartItems === 0) {
          await tx.productVariant.delete({ where: { id: v.id } });
        } else if (v.isActive) {
          await tx.productVariant.update({ where: { id: v.id }, data: { isActive: false } });
        }
      }

      // Existing variants in ascending id order (same order checkout locks stock).
      const current = data.variants
        .filter((v): v is typeof v & { id: string; stockSeen: number } => v.id !== undefined && v.stockSeen !== undefined)
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      for (const v of current) {
        await tx.productVariant.update({
          where: { id: v.id },
          data: { color: v.color, size: v.size, price: v.price, isActive: v.isActive },
        });
        const delta = v.stock - v.stockSeen;
        if (delta === 0) continue;
        const rows = await tx.$queryRaw<{ id: string }[]>`
          UPDATE product_variants SET stock = stock + ${delta}
          WHERE id = ${v.id}::uuid AND stock + ${delta} >= 0
          RETURNING id`;
        if (rows.length === 0) {
          throw new AppError("STOCK_CONFLICT", "Stok berubah karena ada penjualan. Muat ulang lalu coba lagi.", 409);
        }
      }

      const fresh = data.variants.filter((v) => v.id === undefined);
      const auto = await nextSkus(tx, storeId, fresh.filter((v) => !v.sku).length);
      for (const v of fresh) {
        await tx.productVariant.create({
          data: {
            productId,
            sku: v.sku ?? auto.shift()!,
            color: v.color,
            size: v.size,
            price: v.price,
            stock: v.stock,
            isActive: v.isActive,
          },
        });
      }

      await tx.productImage.deleteMany({ where: { productId } });
      await tx.productImage.createMany({
        data: data.images.map((im, i) => ({ productId, url: im.url, isPrimary: im.isPrimary, sortOrder: i })),
      });

      // Archived and banned products keep their status; the form only toggles ACTIVE/DRAFT.
      const status = product.status === "ARCHIVED" || product.status === "BANNED" ? product.status : data.status;
      return tx.product.update({
        where: { id: productId },
        data: {
          name: data.name,
          categoryId: data.categoryId,
          description: data.description || null,
          basePrice: minPriceOf(data.variants),
          compareAtPrice: data.compareAtPrice,
          weightGram: data.weightGram,
          status,
        },
        select: { id: true, slug: true },
      });
    });
  } catch (e) {
    if (uniqueTarget(e) === "sku") throw skuTaken();
    if ((e as { code?: string })?.code === "P2003") {
      throw new AppError("STOCK_CONFLICT", "Produk baru saja dipesan. Muat ulang halaman lalu coba lagi.", 409);
    }
    throw e;
  }
}

export async function setProductStatus(
  storeId: string,
  productId: string,
  status: SellerProductStatusTab,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const product = await findOwned(tx, storeId, productId);
    if (product.status === "BANNED") throw new AppError("PRODUCT_BANNED", "Produk ini diblokir admin", 403);
    if (status === "ACTIVE") {
      const [variants, images] = await Promise.all([
        tx.productVariant.count({ where: { productId, isActive: true } }),
        tx.productImage.count({ where: { productId } }),
      ]);
      if (variants === 0 || images === 0) {
        throw new AppError("INVALID_STATE", "Produk butuh minimal satu varian aktif dan satu foto sebelum diaktifkan", 409);
      }
    }
    await tx.product.update({ where: { id: productId }, data: { status } });
  });
}

export async function listSellerProducts(storeId: string, tab: SellerProductStatusTab): Promise<SellerProductRow[]> {
  const products = await prisma.product.findMany({
    where: { storeId, status: tab },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    include: {
      variants: { select: { price: true, stock: true, isActive: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { url: true } },
    },
  });
  return products.map((p) => {
    const active = p.variants.filter((v) => v.isActive);
    const pool = active.length > 0 ? active : p.variants;
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      status: p.status,
      imageUrl: p.images[0]?.url ?? null,
      minPrice: pool.length ? Math.min(...pool.map((v) => v.price)) : 0,
      maxPrice: pool.length ? Math.max(...pool.map((v) => v.price)) : 0,
      totalStock: active.reduce((s, v) => s + v.stock, 0),
      soldCount: p.soldCount,
    };
  });
}

export async function getSellerProduct(storeId: string, productId: string): Promise<SellerProductForm> {
  if (!uuidSchema.safeParse(productId).success) throw notFound();
  const p = await prisma.product.findFirst({
    where: { id: productId, storeId },
    include: { variants: { orderBy: { sku: "asc" } }, images: { orderBy: { sortOrder: "asc" } } },
  });
  if (!p) throw notFound();
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    categoryId: p.categoryId,
    description: p.description ?? "",
    weightGram: p.weightGram,
    compareAtPrice: p.compareAtPrice,
    productStatus: p.status,
    status: p.status === "ACTIVE" ? "ACTIVE" : "DRAFT",
    images: p.images.map((i) => ({ url: i.url, isPrimary: i.isPrimary })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      color: v.color,
      size: v.size,
      price: v.price,
      stock: v.stock,
      stockSeen: v.stock,
      isActive: v.isActive,
    })),
  };
}
