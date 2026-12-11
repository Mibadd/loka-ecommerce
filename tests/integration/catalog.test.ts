import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { getFacetOptions, getHomeData, getProductDetail, getStore, searchProducts, suggestProducts } from "@/lib/catalog";

describe("catalog service", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("finds the linen shirt for q=linen", async () => {
    const r = await searchProducts({ q: "linen" });
    expect(r.items.map((i) => i.slug)).toContain("loka-relaxed-linen-shirt-sage");
  });

  it("returns 3 products for q=celana", async () => {
    const r = await searchProducts({ q: "celana" });
    expect(r.total).toBe(3);
    expect(r.items).toHaveLength(3);
  });

  it("sorts a category by ascending price", async () => {
    const r = await searchProducts({ category: "celana-bawahan", sort: "price_asc" });
    expect(r.items[0].slug).toBe("karya-parachute-cargo-pants-olive");
    expect(r.items[0].price).toBe(329000);
  });

  it("filters by exact size XL", async () => {
    const r = await searchProducts({ sizes: ["XL"] });
    expect(r.total).toBe(4);
    expect(r.items.map((i) => i.slug).sort()).toEqual(
      [
        "karya-canvas-workwear-jacket-sand",
        "loka-boxy-pullover-hoodie-charcoal",
        "loka-heavyweight-boxy-tee-offwhite",
        "loka-relaxed-linen-shirt-sage",
      ].sort(),
    );
  });

  it("filters by city", async () => {
    const r = await searchProducts({ cities: ["Bandung"] });
    expect(r.total).toBe(3);
    expect(r.items.every((i) => i.storeSlug === "karya-denim-studio")).toBe(true);
  });

  it("filters by minPrice and maxPrice", async () => {
    const min = await searchProducts({ minPrice: 400000 });
    expect(min.items.length).toBeGreaterThan(0);
    expect(min.items.every((i) => i.price >= 400000)).toBe(true);
    const max = await searchProducts({ maxPrice: 200000 });
    expect(max.items.every((i) => i.price <= 200000)).toBe(true);
    expect(max.total).toBe(2);
  });

  it("filters by store slug", async () => {
    const r = await searchProducts({ store: "ruang-carry-goods" });
    expect(r.total).toBe(3);
  });

  it("never returns archived products or inactive-only products", async () => {
    await prisma.product.update({ where: { slug: "loka-relaxed-linen-shirt-sage" }, data: { status: "ARCHIVED" } });
    const r = await searchProducts({ q: "linen" });
    expect(r.items.map((i) => i.slug)).not.toContain("loka-relaxed-linen-shirt-sage");
    expect((await searchProducts({})).total).toBe(9);
    const p = await prisma.product.findUniqueOrThrow({ where: { slug: "ruang-heavy-canvas-everyday-tote-ecru" } });
    await prisma.productVariant.updateMany({ where: { productId: p.id }, data: { isActive: false } });
    expect((await searchProducts({})).total).toBe(8);
  });

  it("paginates with pageSize 20", async () => {
    const r = await searchProducts({ page: 2 });
    expect(r.pageSize).toBe(20);
    expect(r.page).toBe(2);
    expect(r.items).toHaveLength(0);
    expect(r.total).toBe(10);
  });

  it("defaults to bestseller order", async () => {
    const r = await searchProducts({});
    expect(r.items[0].slug).toBe("loka-heavyweight-boxy-tee-offwhite");
  });

  it("suggests boxy tee first for 'tee'", async () => {
    const s = await suggestProducts("tee");
    expect(s[0].slug).toBe("loka-heavyweight-boxy-tee-offwhite");
    expect(s[0].imageUrl).toMatch(/^\/assets\/products\//);
    expect(await suggestProducts("a")).toEqual([]);
  });

  it("home data: curated sorted by discount desc, bestsellers by sold", async () => {
    const h = await getHomeData();
    expect(h.categories).toHaveLength(6);
    const pct = (i: { price: number; compareAtPrice: number | null }) => (i.compareAtPrice! - i.price) / i.compareAtPrice!;
    expect(h.curated.length).toBeGreaterThan(0);
    const max = Math.max(...h.curated.map(pct));
    expect(pct(h.curated[0])).toBe(max);
    for (let i = 1; i < h.curated.length; i++) expect(pct(h.curated[i - 1])).toBeGreaterThanOrEqual(pct(h.curated[i]));
    expect(h.bestsellers[0].soldCount).toBe(1420);
    expect(h.officialStores).toHaveLength(3);
  });

  it("facets and store lookup", async () => {
    const f = await getFacetOptions();
    expect(f.categories).toHaveLength(6);
    expect(f.sizes).toContain("XL");
    expect(f.cities).toContain("Bandung");
    expect((await getStore("karya-denim-studio"))?.tier).toBe("POWER_MERCHANT");
    expect(await getStore("nope")).toBeNull();
  });

  it("clamps absurd numeric params instead of throwing", async () => {
    const pg = await searchProducts({ page: 1e20 });
    expect(pg.items).toHaveLength(0);
    const hi = await searchProducts({ minPrice: 1e30 });
    expect(hi.items).toHaveLength(0);
    const all = await searchProducts({ maxPrice: 1e30 });
    expect(all.total).toBe(10);
    await expect(searchProducts({ page: NaN, minRating: 99, minPrice: -5 })).resolves.toBeDefined();
  });

  it("strips control characters from q", async () => {
    const a = await searchProducts({ q: "\u0000celana" });
    expect(a.total).toBe(3);
    expect(await suggestProducts("\u0000tee")).toHaveLength(1);
  });

  it("treats LIKE wildcards literally in suggest", async () => {
    expect(await suggestProducts("__")).toEqual([]);
    expect(await suggestProducts("%%")).toEqual([]);
  });
  describe("getProductDetail", () => {
    it("returns variants, sorted images, store and category", async () => {
      const d = await getProductDetail("loka-heavyweight-boxy-tee-offwhite");
      expect(d).not.toBeNull();
      expect(d!.name).toMatch(/Tee/i);
      expect(d!.images.length).toBeGreaterThan(0);
      expect(d!.store.slug).toBeTruthy();
      expect(d!.category.slug).toBeTruthy();
      expect(d!.variants.map((v) => v.size)).toEqual(expect.arrayContaining(["S", "M", "L", "XL"]));
      expect(d!.variants.every((v) => typeof v.isActive === "boolean" && typeof v.sku === "string")).toBe(true);
    });

    it("includes inactive variants flagged and sorts images primary first", async () => {
      const p = await prisma.product.findUniqueOrThrow({ where: { slug: "loka-heavyweight-boxy-tee-offwhite" }, include: { variants: true } });
      await prisma.productVariant.update({ where: { id: p.variants[0].id }, data: { isActive: false } });
      await prisma.productImage.updateMany({ where: { productId: p.id }, data: { isPrimary: false, sortOrder: 9 } });
      await prisma.productImage.createMany({
        data: [
          { productId: p.id, url: "/b.jpg", sortOrder: 2, isPrimary: false },
          { productId: p.id, url: "/a.jpg", sortOrder: 1, isPrimary: true },
        ],
      });
      const d = await getProductDetail(p.slug);
      expect(d!.variants.find((v) => v.id === p.variants[0].id)!.isActive).toBe(false);
      expect(d!.variants).toHaveLength(p.variants.length);
      expect(d!.images.map((i) => i.url).slice(0, 2)).toEqual(["/a.jpg", "/b.jpg"]);
    });

    it("returns null for unknown and archived products", async () => {
      expect(await getProductDetail("nope")).toBeNull();
      await prisma.product.update({ where: { slug: "loka-heavyweight-boxy-tee-offwhite" }, data: { status: "ARCHIVED" } });
      expect(await getProductDetail("loka-heavyweight-boxy-tee-offwhite")).toBeNull();
    });
  });
});
