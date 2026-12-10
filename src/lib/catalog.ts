import { Prisma, type StoreTier } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type ProductCardData = {
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
  price: number;
  compareAtPrice: number | null;
  storeName: string;
  storeSlug: string;
  storeTier: StoreTier;
  city: string;
  rating: number;
  soldCount: number;
};

export type SearchParams = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sizes?: string[];
  colors?: string[];
  minRating?: number;
  cities?: string[];
  store?: string;
  sort?: "newest" | "bestseller" | "price_asc" | "price_desc";
  page?: number;
};

export type StoreSummary = {
  id: string;
  slug: string;
  name: string;
  tier: StoreTier;
  city: string;
  province: string;
  description: string | null;
  logoUrl: string | null;
  rating: number;
};

const PAGE_SIZE = 20 as const;
const FALLBACK_IMAGE = "/assets/brand/loka-icon.svg";

const cardInclude = {
  store: true,
  images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
  variants: { where: { isActive: true }, select: { price: true } },
} satisfies Prisma.ProductInclude;

type CardRow = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

function toCard(p: CardRow): ProductCardData {
  const price = p.variants.length ? Math.min(...p.variants.map((v) => v.price)) : p.basePrice;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    imageUrl: p.images[0]?.url ?? FALLBACK_IMAGE,
    price,
    compareAtPrice: p.compareAtPrice,
    storeName: p.store.name,
    storeSlug: p.store.slug,
    storeTier: p.store.tier,
    city: p.store.city,
    rating: Number(p.ratingAvg),
    soldCount: p.soldCount,
  };
}

function toStore(s: {
  id: string; slug: string; name: string; tier: StoreTier; city: string; province: string;
  description: string | null; logoUrl: string | null; ratingAvg: Prisma.Decimal;
}): StoreSummary {
  return {
    id: s.id, slug: s.slug, name: s.name, tier: s.tier, city: s.city, province: s.province,
    description: s.description, logoUrl: s.logoUrl, rating: Number(s.ratingAvg),
  };
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function searchProducts(
  p: SearchParams,
): Promise<{ items: ProductCardData[]; total: number; page: number; pageSize: 20 }> {
  const page = Math.max(1, Math.floor(p.page ?? 1));
  const conds: Prisma.Sql[] = [Prisma.sql`p.status = 'ACTIVE'`, Prisma.sql`mv.minp IS NOT NULL`];

  const q = p.q?.trim();
  if (q) {
    conds.push(Prisma.sql`(
      to_tsvector('indonesian', p.name || ' ' || coalesce(p.description, '')) @@ websearch_to_tsquery('indonesian', ${q})
      OR p.name ILIKE ${"%" + escapeLike(q) + "%"}
    )`);
  }
  if (p.category) conds.push(Prisma.sql`c.slug = ${p.category}`);
  if (p.store) conds.push(Prisma.sql`s.slug = ${p.store}`);
  if (p.minPrice != null) conds.push(Prisma.sql`mv.minp >= ${p.minPrice}`);
  if (p.maxPrice != null) conds.push(Prisma.sql`mv.minp <= ${p.maxPrice}`);
  if (p.minRating != null) conds.push(Prisma.sql`p.rating_avg >= ${p.minRating}`);
  if (p.cities?.length) conds.push(Prisma.sql`s.city = ANY(${p.cities}::text[])`);
  if (p.sizes?.length) {
    conds.push(Prisma.sql`EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active AND v.size = ANY(${p.sizes}::text[]))`);
  }
  if (p.colors?.length) {
    conds.push(Prisma.sql`EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active AND v.color = ANY(${p.colors}::text[]))`);
  }

  const orderBy = {
    newest: Prisma.sql`p.created_at DESC, p.id`,
    bestseller: Prisma.sql`p.sold_count DESC, p.id`,
    price_asc: Prisma.sql`mv.minp ASC, p.sold_count DESC, p.id`,
    price_desc: Prisma.sql`mv.minp DESC, p.sold_count DESC, p.id`,
  }[p.sort ?? "bestseller"];

  const rows = await prisma.$queryRaw<{ id: string; total: bigint }[]>(Prisma.sql`
    SELECT p.id, count(*) OVER () AS total
    FROM products p
    JOIN stores s ON s.id = p.store_id
    JOIN categories c ON c.id = p.category_id
    JOIN LATERAL (
      SELECT min(v.price) AS minp FROM product_variants v WHERE v.product_id = p.id AND v.is_active
    ) mv ON true
    WHERE ${Prisma.join(conds, " AND ")}
    ORDER BY ${orderBy}
    LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}
  `);

  let total = rows.length ? Number(rows[0].total) : 0;
  if (rows.length === 0 && page > 1) {
    // Page beyond the end: count separately so callers can still show totals.
    const c = await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
      SELECT count(*) AS n
      FROM products p
      JOIN stores s ON s.id = p.store_id
      JOIN categories c ON c.id = p.category_id
      JOIN LATERAL (
        SELECT min(v.price) AS minp FROM product_variants v WHERE v.product_id = p.id AND v.is_active
      ) mv ON true
      WHERE ${Prisma.join(conds, " AND ")}
    `);
    total = Number(c[0]?.n ?? 0);
  }

  const products = await prisma.product.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    include: cardInclude,
  });
  const byId = new Map(products.map((x) => [x.id, x]));
  const items = rows.map((r) => byId.get(r.id)).filter((x): x is CardRow => !!x).map(toCard);
  return { items, total, page, pageSize: PAGE_SIZE };
}

export async function suggestProducts(
  q: string,
  limit = 6,
): Promise<{ slug: string; name: string; imageUrl: string }[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const rows = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      variants: { some: { isActive: true } },
      name: { contains: term, mode: "insensitive" },
    },
    orderBy: [{ soldCount: "desc" }, { id: "asc" }],
    take: limit,
    include: { images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 } },
  });
  return rows.map((r) => ({ slug: r.slug, name: r.name, imageUrl: r.images[0]?.url ?? FALLBACK_IMAGE }));
}

export async function getFacetOptions(): Promise<{
  categories: { slug: string; name: string }[];
  sizes: string[];
  colors: string[];
  cities: string[];
}> {
  const activeProduct = { status: "ACTIVE" as const };
  const [categories, sizeRows, colorRows, cityRows] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    prisma.productVariant.findMany({
      where: { isActive: true, size: { not: null }, product: activeProduct },
      distinct: ["size"], select: { size: true }, orderBy: { size: "asc" },
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, color: { not: null }, product: activeProduct },
      distinct: ["color"], select: { color: true }, orderBy: { color: "asc" },
    }),
    prisma.store.findMany({
      where: { products: { some: activeProduct } },
      distinct: ["city"], select: { city: true }, orderBy: { city: "asc" },
    }),
  ]);
  return {
    categories,
    sizes: sizeRows.map((r) => r.size!),
    colors: colorRows.map((r) => r.color!),
    cities: cityRows.map((r) => r.city),
  };
}

export async function getHomeData(): Promise<{
  categories: { slug: string; name: string; icon: string | null }[];
  curated: ProductCardData[];
  bestsellers: ProductCardData[];
  officialStores: StoreSummary[];
}> {
  const base = { status: "ACTIVE" as const, variants: { some: { isActive: true } } };
  const [categories, discounted, best, stores] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { slug: true, name: true, icon: true } }),
    prisma.product.findMany({ where: { ...base, compareAtPrice: { not: null } }, include: cardInclude }),
    prisma.product.findMany({
      where: base, include: cardInclude, orderBy: [{ soldCount: "desc" }, { id: "asc" }], take: 8,
    }),
    prisma.store.findMany({
      where: { tier: { in: ["OFFICIAL_STORE", "POWER_MERCHANT"] } },
      orderBy: [{ tier: "desc" }, { name: "asc" }],
    }),
  ]);
  const pct = (c: ProductCardData) => (c.compareAtPrice && c.compareAtPrice > c.price ? (c.compareAtPrice - c.price) / c.compareAtPrice : 0);
  const curated = discounted.map(toCard).filter((c) => pct(c) > 0).sort((a, b) => pct(b) - pct(a)).slice(0, 8);
  return { categories, curated, bestsellers: best.map(toCard), officialStores: stores.map(toStore) };
}

export async function getStore(slug: string): Promise<StoreSummary | null> {
  const s = await prisma.store.findUnique({ where: { slug } });
  return s ? toStore(s) : null;
}
