import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

export type CartLine = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  variantLabel: string;
  imageUrl: string | null;
  unitPrice: number;
  compareAtPrice: number | null;
  quantity: number;
  stock: number;
  isSelected: boolean;
  isAvailable: boolean;
  weightGram: number;
};
export type CartGroup = {
  store: { id: string; slug: string; name: string; tier: string; city: string; province: string };
  items: CartLine[];
};
export type CartView = { groups: CartGroup[]; selectedSubtotal: number; selectedCount: number; totalCount: number };

const quantitySchema = z.number().int().min(1);
const uuid = z.uuid();

/** A cart line can be bought: variant active, product ACTIVE, at least one unit in stock. */
export function isPurchasable(v: { isActive: boolean; stock: number }, productStatus: string): boolean {
  return v.isActive && productStatus === "ACTIVE" && v.stock > 0;
}

export const ownStoreError = () =>
  new AppError("OWN_STORE", "Kamu tidak bisa membeli produk dari tokomu sendiri", 400);

const EMPTY: CartView = { groups: [], selectedSubtotal: 0, selectedCount: 0, totalCount: 0 };

export async function getCart(userId: string): Promise<CartView> {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          variant: {
            include: {
              product: {
                include: { store: true, images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 } },
              },
            },
          },
        },
      },
    },
  });
  if (!cart || cart.items.length === 0) return { ...EMPTY, groups: [] };

  const groups = new Map<string, CartGroup>();
  const latest = new Map<string, number>();
  let selectedSubtotal = 0;
  let selectedCount = 0;
  let totalCount = 0;
  for (const it of cart.items) {
    const v = it.variant;
    const p = v.product;
    const isAvailable = isPurchasable(v, p.status);
    const isSelected = isAvailable && it.isSelected;
    const line: CartLine = {
      id: it.id,
      variantId: v.id,
      productSlug: p.slug,
      productName: p.name,
      variantLabel: [v.color, v.size].filter(Boolean).join(" / "),
      imageUrl: p.images[0]?.url ?? null,
      unitPrice: v.price,
      compareAtPrice: p.compareAtPrice,
      quantity: it.quantity,
      stock: v.stock,
      isSelected,
      isAvailable,
      weightGram: p.weightGram,
    };
    totalCount += it.quantity;
    if (isSelected) {
      selectedSubtotal += v.price * it.quantity;
      selectedCount += it.quantity;
    }
    const s = p.store;
    let g = groups.get(s.id);
    if (!g) {
      g = { store: { id: s.id, slug: s.slug, name: s.name, tier: s.tier, city: s.city, province: s.province }, items: [] };
      groups.set(s.id, g);
    }
    g.items.push(line);
    latest.set(s.id, Math.max(latest.get(s.id) ?? 0, it.createdAt.getTime()));
  }
  // Groups ordered by their most recently added item.
  const ordered = [...groups.values()].sort((a, b) => latest.get(b.store.id)! - latest.get(a.store.id)!);
  return { groups: ordered, selectedSubtotal, selectedCount, totalCount };
}

export async function addToCart(userId: string, variantId: string, quantity: number): Promise<CartView> {
  const qty = quantitySchema.safeParse(quantity);
  if (!qty.success) throw new AppError("INVALID_QUANTITY", "Jumlah minimal 1", 422);
  const variant = uuid.safeParse(variantId).success
    ? await prisma.productVariant.findUnique({ where: { id: variantId }, include: { product: { select: { status: true, store: { select: { ownerId: true } } } } } })
    : null;
  if (!variant) throw new AppError("NOT_FOUND", "Varian produk tidak ditemukan", 404);
  if (variant.product.store.ownerId === userId) throw ownStoreError();
  if (!isPurchasable(variant, variant.product.status)) {
    throw new AppError("OUT_OF_STOCK", "Stok produk habis", 409);
  }
  // Concurrent first adds can collide on the unique cart (userId) or (cartId, variantId); retry re-reads.
  for (let attempt = 0; ; attempt++) {
    try {
      await prisma.$transaction(async (tx) => {
        const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
        const existing = await tx.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
        const merged = Math.min((existing?.quantity ?? 0) + qty.data, variant.stock);
        if (existing) await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: merged } });
        else await tx.cartItem.create({ data: { cartId: cart.id, variantId, quantity: merged } });
        await tx.cart.update({ where: { id: cart.id }, data: {} });
      });
      break;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002" && attempt < 3) continue;
      throw e;
    }
  }
  return getCart(userId);
}

async function findOwnedItem(userId: string, itemId: string) {
  const item = uuid.safeParse(itemId).success
    ? await prisma.cartItem.findFirst({
        where: { id: itemId, cart: { userId } },
        include: { variant: { include: { product: { select: { status: true } } } } },
      })
    : null;
  if (!item) throw new AppError("NOT_FOUND", "Item keranjang tidak ditemukan", 404);
  return item;
}

export async function updateCartItem(
  userId: string,
  itemId: string,
  patch: { quantity?: number; isSelected?: boolean },
): Promise<CartView> {
  const item = await findOwnedItem(userId, itemId);
  const data: { quantity?: number; isSelected?: boolean } = {};
  if (patch.quantity !== undefined) {
    const q = quantitySchema.safeParse(patch.quantity);
    if (!q.success) throw new AppError("INVALID_QUANTITY", "Jumlah minimal 1", 422);
    data.quantity = item.variant.stock > 0 ? Math.min(q.data, item.variant.stock) : q.data;
  }
  if (patch.isSelected !== undefined) {
    const available = isPurchasable(item.variant, item.variant.product.status);
    data.isSelected = patch.isSelected && available;
  }
  if (Object.keys(data).length > 0) await prisma.cartItem.update({ where: { id: itemId }, data });
  return getCart(userId);
}

export async function setStoreSelection(userId: string, storeId: string, isSelected: boolean): Promise<CartView> {
  if (!uuid.safeParse(storeId).success) throw new AppError("NOT_FOUND", "Toko tidak ditemukan", 404);
  const base = { cart: { userId }, variant: { product: { storeId } } };
  if (!isSelected) {
    await prisma.cartItem.updateMany({ where: base, data: { isSelected: false } });
  } else {
    await prisma.cartItem.updateMany({
      where: { ...base, variant: { ...base.variant, isActive: true, stock: { gt: 0 }, product: { storeId, status: "ACTIVE" } } },
      data: { isSelected: true },
    });
  }
  return getCart(userId);
}

export async function removeCartItem(userId: string, itemId: string): Promise<CartView> {
  await findOwnedItem(userId, itemId);
  await prisma.cartItem.delete({ where: { id: itemId } });
  return getCart(userId);
}
