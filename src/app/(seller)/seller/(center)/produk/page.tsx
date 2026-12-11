import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/lib/seller-session";
import { listSellerProducts, type SellerProductStatusTab } from "@/lib/seller-products";
import { SellerProductTable } from "@/components/seller/SellerProductTable";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Produk — Seller Center LOKA" };

const TABS: { value: SellerProductStatusTab; label: string }[] = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "DRAFT", label: "Draf" },
  { value: "ARCHIVED", label: "Diarsipkan" },
];

export default async function SellerProductsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { store } = await requireSeller();
  const { status } = await searchParams;
  const tab = TABS.find((t) => t.value === status)?.value ?? "ACTIVE";
  const products = await listSellerProducts(store.id, tab);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-bold">Produk</h1>
        <Link href="/seller/produk/baru" className={cn(buttonVariants(), "h-10 rounded-control bg-accent px-4 text-white hover:bg-accent-hover")}>
          Tambah Produk
        </Link>
      </div>
      <nav aria-label="Status produk" className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/seller/produk?status=${t.value}`}
            aria-current={t.value === tab ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              t.value === tab ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <SellerProductTable products={products} />
    </div>
  );
}
