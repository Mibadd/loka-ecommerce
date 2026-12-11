import type { Metadata } from "next";
import { requireSeller } from "@/lib/seller-session";
import { prisma } from "@/lib/prisma";
import { ProductForm } from "@/components/seller/ProductForm";

export const metadata: Metadata = { title: "Tambah Produk — Seller Center LOKA" };

export default async function NewProductPage() {
  await requireSeller();
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Tambah Produk</h1>
      <ProductForm categories={categories} />
    </div>
  );
}
