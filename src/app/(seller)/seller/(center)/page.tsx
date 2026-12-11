import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/lib/seller-session";
import { getSellerDashboard } from "@/lib/seller-dashboard";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/datetime";
import { StatCard } from "@/components/seller/StatCard";
import { StatusBadge } from "@/components/orders/StatusBadge";

export const metadata: Metadata = { title: "Dashboard — Seller Center LOKA" };
export const dynamic = "force-dynamic";

export default async function SellerDashboardPage() {
  const { store } = await requireSeller();
  const d = await getSellerDashboard(store.id);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Dashboard</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard
          label="Perlu diproses"
          value={d.toProcess.count}
          href="/seller/pesanan?tab=new"
          hint={d.toProcess.nearestRespondBy ? `Respons sebelum ${formatWib(d.toProcess.nearestRespondBy)}` : undefined}
          tone={d.toProcess.count > 0 ? "warning" : undefined}
        />
        <StatCard label="Siap dikirim" value={d.readyToShip} href="/seller/pesanan?tab=ready" />
        <StatCard label="Pesanan bulan ini" value={d.ordersThisMonth} />
        <StatCard label="Pendapatan bersih bulan ini" value={formatRupiah(d.netThisMonth)} mono />
        <StatCard label="Saldo tersedia" value={formatRupiah(d.available)} mono href="/seller/keuangan" />
        <StatCard label="Saldo tertahan" value={formatRupiah(d.held)} mono hint="Cair setelah pesanan selesai" />
      </div>

      <section aria-labelledby="aksi" className="flex flex-col gap-3">
        <h2 id="aksi" className="font-heading text-lg font-semibold">Butuh tindakan</h2>
        {d.actionOrders.length === 0 ? (
          <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-ink-2">Tidak ada pesanan yang perlu diproses.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {d.actionOrders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/seller/pesanan/${o.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface p-3 hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex flex-col">
                    <span className="font-mono text-sm">{o.invoiceNumber}</span>
                    <span className="text-xs text-ink-2">
                      {o.recipientName}
                      {o.respondBy && <span className="text-warning"> &middot; Respons sebelum {formatWib(o.respondBy)}</span>}
                    </span>
                  </span>
                  <StatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="stok" className="flex flex-col gap-3">
        <h2 id="stok" className="font-heading text-lg font-semibold">Stok menipis</h2>
        {d.lowStock.length === 0 ? (
          <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-ink-2">Semua stok aman.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {d.lowStock.map((v, i) => (
              <li key={`${v.productId}-${i}`}>
                <Link
                  href={`/seller/produk/${v.productId}`}
                  className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface p-3 hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex flex-col">
                    <span className="text-sm font-medium">{v.name}</span>
                    <span className="text-xs text-ink-2">{v.variantLabel}</span>
                  </span>
                  <span className="font-mono text-sm tabular-nums text-warning">Sisa {v.stock}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
