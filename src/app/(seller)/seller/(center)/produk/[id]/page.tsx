import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireSeller } from "@/lib/seller-session";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { getSellerProduct } from "@/lib/seller-products";
import { ProductForm } from "@/components/seller/ProductForm";

export const metadata: Metadata = { title: "Ubah Produk — Seller Center LOKA" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { store } = await requireSeller();
  const { id } = await params;
  const [product, categories] = await Promise.all([
    getSellerProduct(store.id, id).catch((e) => {
      if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
      throw e;
    }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Ubah Produk</h1>
      <ProductForm categories={categories} product={product} />
    </div>
  );
}
