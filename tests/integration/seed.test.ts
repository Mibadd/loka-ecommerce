import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { seedDatabase } from "../../prisma/seed-lib";
import catalog from "../../prisma/catalog-seed.json";

describe("seedDatabase", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("seeds the catalog", async () => {
    expect(await prisma.store.count()).toBe(3);
    expect(await prisma.category.count()).toBe(6);
    expect(await prisma.product.count()).toBe(10);
    expect(await prisma.product.count({ where: { status: "ACTIVE" } })).toBe(10);
    expect(await prisma.productVariant.count()).toBe(33);
    expect(await prisma.productImage.count()).toBe(10);
    expect(
      await prisma.productImage.count({ where: { url: { startsWith: "/assets/products/" } } }),
    ).toBe(10);
  });

  it("seeds vouchers with HEMAT50K bound to the Essentials store", async () => {
    expect(await prisma.voucher.count()).toBe(3);
    const v = await prisma.voucher.findUniqueOrThrow({
      where: { code: "HEMAT50K" },
      include: { store: true },
    });
    expect(v.scope).toBe("STORE");
    expect(v.store?.slug).toBe("loka-essentials-official");
  });

  it("seeds users and the buyer's default address", async () => {
    expect(await prisma.user.count()).toBe(5);
    const buyer = await prisma.user.findUniqueOrThrow({
      where: { email: "buyer@loka.id" },
      include: { addresses: true },
    });
    expect(buyer.role).toBe("BUYER");
    expect(buyer.addresses).toHaveLength(1);
    expect(buyer.addresses[0].isDefault).toBe(true);
    expect(buyer.addresses[0].city).toBe("Jakarta Barat");
    expect(buyer.addresses[0].province).toBe("DKI Jakarta");
  });

  it("copies soldCount and ratingAvg from the JSON", async () => {
    for (const p of catalog.products) {
      const row = await prisma.product.findUniqueOrThrow({ where: { slug: p.slug } });
      expect(row.soldCount).toBe(p.sold_count);
      expect(Number(row.ratingAvg)).toBeCloseTo(p.rating, 5);
    }
  });

  it("is idempotent", async () => {
    await seedDatabase(prisma);
    expect(await prisma.product.count()).toBe(10);
    expect(await prisma.productVariant.count()).toBe(33);
    expect(await prisma.productImage.count()).toBe(10);
    expect(await prisma.user.count()).toBe(5);
  });
});
