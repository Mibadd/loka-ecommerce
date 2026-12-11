import { beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";

process.env.MIDTRANS_MODE = "mock";

import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { addToCart, getCart } from "@/lib/cart";
import { searchProducts } from "@/lib/catalog";
import { createCheckout } from "@/lib/checkout";
import {
  createProduct,
  getSellerProduct,
  listSellerProducts,
  setProductStatus,
  updateProduct,
} from "@/lib/seller-products";

let lkeId: string;
let kduId: string;
let buyerId: string;
let addressId: string;
let categoryId: string;

const IMG = [{ url: "/assets/products/x.jpg", isPrimary: true }];

type V = Record<string, unknown>;
const baseInput = (over: Record<string, unknown> = {}) => ({
  name: "Kemeja Zebrano Linen",
  categoryId,
  description: "Kemeja linen adem",
  weightGram: 300,
  compareAtPrice: null,
  status: "ACTIVE",
  images: IMG,
  variants: [
    { color: "Hitam", size: "M", price: 150_000, stock: 60, isActive: true },
    { color: "Hitam", size: "L", price: 160_000, stock: 10, isActive: true },
  ] as V[],
  ...over,
});

async function expectAppError(p: Promise<unknown>, code: string): Promise<AppError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

const load = (id: string) =>
  prisma.product.findUniqueOrThrow({ where: { id }, include: { variants: { orderBy: { sku: "asc" } }, images: true } });

/** Form payload for an existing product, as the editor would send it back. */
async function formOf(storeId: string, id: string) {
  const f = await getSellerProduct(storeId, id);
  return {
    name: f.name,
    categoryId: f.categoryId,
    description: f.description,
    weightGram: f.weightGram,
    compareAtPrice: f.compareAtPrice,
    status: f.status,
    images: f.images,
    variants: f.variants,
  };
}

describe("seller products", () => {
  beforeEach(async () => {
    await resetDb();
    buyerId = (await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } })).id;
    addressId = (await prisma.address.findFirstOrThrow({ where: { userId: buyerId, isDefault: true } })).id;
    lkeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
    kduId = (await prisma.store.findUniqueOrThrow({ where: { code: "KDU" } })).id;
    categoryId = (await prisma.category.findFirstOrThrow()).id;
  });

  it("an ACTIVE product is found by searchProducts; a DRAFT is not", async () => {
    const a = await createProduct(lkeId, baseInput());
    const b = await createProduct(lkeId, baseInput({ name: "Kemeja Zebrano Draf", status: "DRAFT" }));
    const found = await searchProducts({ q: "Zebrano" });
    const slugs = found.items.map((i) => i.slug);
    expect(slugs).toContain(a.slug);
    expect(slugs).not.toContain(b.slug);
  });

  it("creates basePrice, SKUs, slug and images", async () => {
    const { id, slug } = await createProduct(lkeId, baseInput({ compareAtPrice: 200_000 }));
    const p = await load(id);
    expect(slug).toBe("kemeja-zebrano-linen");
    expect(p.basePrice).toBe(150_000);
    expect(p.status).toBe("ACTIVE");
    expect(p.variants.map((v) => v.sku)).toEqual(["LKE-0001", "LKE-0002"]);
    expect(p.images).toHaveLength(1);
    const again = await createProduct(lkeId, baseInput());
    expect(again.slug).toMatch(/^kemeja-zebrano-linen-[a-z0-9]{4}$/);
    const third = await load(again.id);
    expect(third.variants.map((v) => v.sku)).toEqual(["LKE-0003", "LKE-0004"]);
  });

  it("renaming a variant color keeps its id and leaves order snapshots unchanged", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const before = await load(id);
    const m = before.variants.find((v) => v.size === "M")!;
    await addToCart(buyerId, m.id, 1);
    await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });

    const form = await formOf(lkeId, id);
    const stockAfterSale = (await prisma.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock;
    expect(stockAfterSale).toBe(59);
    form.variants = form.variants.map((v) => (v.id === m.id ? { ...v, color: "Black", stockSeen: 59 } : { ...v }));
    await updateProduct(lkeId, id, form);

    const after = await prisma.productVariant.findUniqueOrThrow({ where: { id: m.id } });
    expect(after.color).toBe("Black");
    expect(after.stock).toBe(59);
    const item = await prisma.orderItem.findFirstOrThrow({ where: { variantId: m.id } });
    expect(item.variantLabelSnapshot).toBe("Hitam / M");
  });

  it("omitted variant referenced by a concurrent uncommitted cart insert is deactivated, not deleted or 500", async () => {
    const { id } = await createProduct(
      lkeId,
      baseInput({
        variants: [
          { color: "Hitam", size: "M", price: 150_000, stock: 5, isActive: true },
          { color: "Hitam", size: "L", price: 150_000, stock: 5, isActive: true },
        ],
      }),
    );
    const p = await load(id);
    const [m, l] = ["M", "L"].map((sz) => p.variants.find((v) => v.size === sz)!);
    const cart = await prisma.cart.upsert({ where: { userId: buyerId }, create: { userId: buyerId }, update: {} });
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let inserted!: () => void;
    const gotInsert = new Promise<void>((r) => (inserted = r));
    const buyer = prisma.$transaction(async (tx) => {
      await tx.cartItem.create({ data: { cartId: cart.id, variantId: l.id, quantity: 1 } });
      inserted();
      await held;
    });
    await gotInsert;
    const form = await formOf(lkeId, id);
    form.variants = form.variants.filter((v) => v.id === m.id);
    const upd = updateProduct(lkeId, id, form);
    await new Promise((r) => setTimeout(r, 400));
    release();
    await Promise.all([buyer, upd]);
    const row = await prisma.productVariant.findUniqueOrThrow({ where: { id: l.id } });
    expect(row.isActive).toBe(false);
  });

  it("omitted variants: deleted when unreferenced, deactivated when referenced", async () => {
    const { id } = await createProduct(
      lkeId,
      baseInput({
        variants: [
          { color: "Hitam", size: "M", price: 150_000, stock: 5, isActive: true },
          { color: "Hitam", size: "L", price: 150_000, stock: 5, isActive: true },
          { color: "Hitam", size: "XL", price: 150_000, stock: 5, isActive: true },
        ],
      }),
    );
    const p = await load(id);
    const [m, l, xl] = ["M", "L", "XL"].map((s) => p.variants.find((v) => v.size === s)!);
    await addToCart(buyerId, l.id, 1);
    await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });
    await addToCart(buyerId, xl.id, 1); // referenced by a cart item only

    const form = await formOf(lkeId, id);
    form.variants = form.variants.filter((v) => v.id === m.id);
    await updateProduct(lkeId, id, form);

    const rows = await prisma.productVariant.findMany({ where: { productId: id } });
    expect(rows.map((r) => r.id).sort()).toEqual([m.id, l.id, xl.id].sort());
    expect(rows.find((r) => r.id === l.id)!.isActive).toBe(false);
    expect(rows.find((r) => r.id === xl.id)!.isActive).toBe(false);
    expect(rows.find((r) => r.id === m.id)!.isActive).toBe(true);

    // A variant with no references at all is deleted.
    const form2 = await formOf(lkeId, id);
    form2.variants = [...form2.variants, { color: "Putih", size: "S", price: 150_000, stock: 1, isActive: true } as never];
    const upd = await updateProduct(lkeId, id, form2);
    const fresh = await load(upd.id);
    const putih = fresh.variants.find((v) => v.color === "Putih")!;
    const form3 = await formOf(lkeId, id);
    form3.variants = form3.variants.filter((v) => v.id !== putih.id);
    await updateProduct(lkeId, id, form3);
    expect(await prisma.productVariant.findUnique({ where: { id: putih.id } })).toBeNull();
  });

  it("stock edit applies a delta on top of a concurrent sale", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const p = await load(id);
    const m = p.variants.find((v) => v.size === "M")!;
    const form = await formOf(lkeId, id); // stockSeen 60
    await prisma.productVariant.update({ where: { id: m.id }, data: { stock: { decrement: 2 } } });
    form.variants = form.variants.map((v) => (v.id === m.id ? { ...v, stock: 70 } : v));
    await updateProduct(lkeId, id, form);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(68);
  });

  it("a stock edit that would go negative gives STOCK_CONFLICT and changes nothing", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const p = await load(id);
    const m = p.variants.find((v) => v.size === "M")!;
    const form = await formOf(lkeId, id);
    await prisma.productVariant.update({ where: { id: m.id }, data: { stock: 1 } });
    form.variants = form.variants.map((v) => (v.id === m.id ? { ...v, stock: 0 } : v));
    form.name = "Nama Baru Zebrano";
    await expectAppError(updateProduct(lkeId, id, form), "STOCK_CONFLICT");
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(1);
    expect((await load(id)).name).toBe("Kemeja Zebrano Linen");
  });

  it("rejects duplicate color/size pairs and a compareAtPrice not above the max price", async () => {
    const dup = baseInput({
      variants: [
        { color: "Hitam", size: "M", price: 150_000, stock: 1, isActive: true },
        { color: "Hitam", size: "M", price: 160_000, stock: 1, isActive: true },
      ],
    });
    await expect(createProduct(lkeId, dup)).rejects.toBeInstanceOf(ZodError);
    const cmp = baseInput({
      compareAtPrice: 189_000,
      variants: [{ color: null, size: null, price: 189_000, stock: 1, isActive: true }],
    });
    await expect(createProduct(lkeId, cmp)).rejects.toThrow(/Harga coret harus lebih tinggi/);
    await expect(createProduct(lkeId, cmp)).rejects.toBeInstanceOf(ZodError);
  });

  it("another store's product is NOT_FOUND", async () => {
    const kdu = await prisma.product.findFirstOrThrow({ where: { storeId: kduId } });
    await expectAppError(updateProduct(lkeId, kdu.id, baseInput()), "NOT_FOUND");
    await expectAppError(getSellerProduct(lkeId, kdu.id), "NOT_FOUND");
    await expectAppError(setProductStatus(lkeId, kdu.id, "ARCHIVED"), "NOT_FOUND");
    await expectAppError(getSellerProduct(lkeId, "not-a-uuid"), "NOT_FOUND");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: kdu.id } })).status).toBe("ACTIVE");
  });

  it("a BANNED product cannot be reactivated by the seller", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    await prisma.product.update({ where: { id }, data: { status: "BANNED" } });
    const err = await expectAppError(setProductStatus(lkeId, id, "ACTIVE"), "PRODUCT_BANNED");
    expect(err.status).toBe(403);
    expect(err.message).toBe("Produk ini diblokir admin");
  });

  it("activation needs an active variant; archive hides and activate restores the product", async () => {
    const { id, slug } = await createProduct(lkeId, baseInput({ name: "Kemeja Quokka Aktif" }));
    await setProductStatus(lkeId, id, "ARCHIVED");
    expect((await searchProducts({ q: "Quokka" })).items).toHaveLength(0);
    expect((await listSellerProducts(lkeId, "ARCHIVED")).map((r) => r.id)).toContain(id);
    await setProductStatus(lkeId, id, "ACTIVE");
    expect((await searchProducts({ q: "Quokka" })).items.map((i) => i.slug)).toEqual([slug]);
    await prisma.productVariant.updateMany({ where: { productId: id }, data: { isActive: false } });
    await setProductStatus(lkeId, id, "ARCHIVED");
    await expectAppError(setProductStatus(lkeId, id, "ACTIVE"), "INVALID_STATE");
  });

  it("lists rows with price range, total stock and image", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const row = (await listSellerProducts(lkeId, "ACTIVE")).find((r) => r.id === id)!;
    expect(row).toMatchObject({ minPrice: 150_000, maxPrice: 160_000, totalStock: 70, soldCount: 0, imageUrl: IMG[0].url });
  });

  it("a deactivated variant shows unavailable in the cart and checkout skips it", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const p = await load(id);
    const m = p.variants.find((v) => v.size === "M")!;
    const l = p.variants.find((v) => v.size === "L")!;
    await addToCart(buyerId, m.id, 1);
    await addToCart(buyerId, l.id, 1);
    const form = await formOf(lkeId, id);
    form.variants = form.variants.map((v) => (v.id === m.id ? { ...v, isActive: false } : v));
    await updateProduct(lkeId, id, form);

    const lines = (await getCart(buyerId)).groups.flatMap((g) => g.items);
    expect(lines.find((x) => x.variantId === m.id)!.isAvailable).toBe(false);
    expect(lines.find((x) => x.variantId === l.id)!.isAvailable).toBe(true);

    await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });
    const items = await prisma.orderItem.findMany({ where: { variantId: { in: [m.id, l.id] } } });
    expect(items.map((i) => i.variantId)).toEqual([l.id]);
  });

  it("rejects a new variant whose pair matches a retained inactive row, changing nothing", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const p = await load(id);
    const m = p.variants.find((v) => v.size === "M")!;
    const l = p.variants.find((v) => v.size === "L")!;
    await addToCart(buyerId, l.id, 1);
    await createCheckout(buyerId, { addressId, shipping: { [lkeId]: { courierCode: "jne", service: "REG" } } });
    const dropL = await formOf(lkeId, id);
    dropL.variants = dropL.variants.filter((v) => v.id === m.id);
    await updateProduct(lkeId, id, dropL);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: l.id } })).isActive).toBe(false);

    const form = await formOf(lkeId, id);
    form.variants = [
      ...form.variants.filter((v) => v.id === m.id).map((v) => ({ ...v, stock: v.stock + 5 })),
      { color: "Hitam", size: "L", price: 160_000, stock: 3, isActive: true } as never,
    ];
    const err = await expectAppError(updateProduct(lkeId, id, form), "VALIDATION_ERROR");
    expect(err.status).toBe(422);
    expect(err.message).toBe("Kombinasi warna dan ukuran sudah ada pada varian lain");
    const rows = await prisma.productVariant.findMany({ where: { productId: id } });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === m.id)!.stock).toBe(60);
  });

  it("rejects a duplicate variant id", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const form = await formOf(lkeId, id);
    form.variants = [form.variants[0], { ...form.variants[0], size: "XL" }];
    await expect(updateProduct(lkeId, id, form)).rejects.toBeInstanceOf(ZodError);
    await expect(updateProduct(lkeId, id, form)).rejects.toThrow(/Varian duplikat/);
  });

  it("a variant id from another store is NOT_FOUND", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const foreign = await prisma.productVariant.findFirstOrThrow({ where: { product: { storeId: kduId } } });
    const form = await formOf(lkeId, id);
    form.variants = [{ ...form.variants[0], id: foreign.id, stockSeen: foreign.stock }];
    await expectAppError(updateProduct(lkeId, id, form), "NOT_FOUND");
  });

  it("updating a BANNED product with status ACTIVE gives PRODUCT_BANNED", async () => {
    const { id } = await createProduct(lkeId, baseInput());
    const form = await formOf(lkeId, id);
    await prisma.product.update({ where: { id }, data: { status: "BANNED" } });
    await expectAppError(updateProduct(lkeId, id, form), "PRODUCT_BANNED");
  });
});
