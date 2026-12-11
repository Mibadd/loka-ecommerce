"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SellerProductRow } from "@/lib/seller-products";
import { formatRupiah } from "@/lib/money";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const price = (p: SellerProductRow) =>
  p.minPrice === p.maxPrice ? formatRupiah(p.minPrice) : `${formatRupiah(p.minPrice)} - ${formatRupiah(p.maxPrice)}`;

export function SellerProductTable({ products }: { products: SellerProductRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function setStatus(id: string, status: "ACTIVE" | "ARCHIVED") {
    setBusy(id);
    try {
      const res = await fetch(`/api/seller/products/${id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) return toast.error(json?.message ?? "Gagal mengubah status produk");
      toast.success(status === "ACTIVE" ? "Produk diaktifkan" : "Produk diarsipkan");
      router.refresh();
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(null);
    }
  }

  if (products.length === 0) {
    return <p className="rounded-card border border-border bg-surface p-8 text-center text-sm text-ink-2">Belum ada produk di tab ini.</p>;
  }

  const actions = (p: SellerProductRow) => (
    <div className="flex flex-wrap gap-2">
      <Link href={`/seller/produk/${p.id}`} className={cn(buttonVariants({ variant: "outline" }), "h-9 rounded-control px-3")}>Ubah</Link>
      {p.status !== "ACTIVE" && (
        <Button variant="outline" className="h-9 rounded-control px-3" disabled={busy === p.id} onClick={() => setStatus(p.id, "ACTIVE")}>Aktifkan</Button>
      )}
      {p.status !== "ARCHIVED" && (
        <Button variant="ghost" className="h-9 rounded-control px-3" disabled={busy === p.id} onClick={() => setStatus(p.id, "ARCHIVED")}>Arsipkan</Button>
      )}
    </div>
  );
  const thumb = (p: SellerProductRow) => (
    <div className="size-14 shrink-0 overflow-hidden rounded-control border border-border bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.imageUrl && <img src={p.imageUrl} alt={p.name} className="size-full object-cover" />}
    </div>
  );

  return (
    <>
      <div className="hidden overflow-x-auto rounded-card border border-border bg-surface md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-ink-2">
              <th className="p-3 font-medium">Produk</th>
              <th className="p-3 font-medium">Harga</th>
              <th className="p-3 text-right font-medium">Stok</th>
              <th className="p-3 text-right font-medium">Terjual</th>
              <th className="p-3 font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-b border-border last:border-0">
                <td className="p-3"><div className="flex items-center gap-3">{thumb(p)}<span className="font-medium">{p.name}</span></div></td>
                <td className="p-3 font-mono tabular-nums">{price(p)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{p.totalStock}</td>
                <td className="p-3 text-right font-mono tabular-nums">{p.soldCount}</td>
                <td className="p-3">{actions(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {products.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
            <div className="flex gap-3">
              {thumb(p)}
              <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="font-mono text-sm tabular-nums">{price(p)}</p>
                <p className="text-xs text-ink-2">Stok {p.totalStock} · Terjual {p.soldCount}</p>
              </div>
            </div>
            {actions(p)}
          </li>
        ))}
      </ul>
    </>
  );
}
