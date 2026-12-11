import type { Store } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export type SellerStore = Store;

export async function getSellerStore(userId: string): Promise<SellerStore> {
  const store = await prisma.store.findUnique({ where: { ownerId: userId } });
  if (!store) throw new AppError("NOT_SELLER", "Kamu belum punya toko", 403);
  return store;
}

export async function requireSeller(): Promise<{
  user: { id: string; email: string; name: string };
  store: SellerStore;
}> {
  const u = await requireUser();
  const store = await getSellerStore(u.id);
  return { user: { id: u.id, email: u.email, name: u.name }, store };
}
