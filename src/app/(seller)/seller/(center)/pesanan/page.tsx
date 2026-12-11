import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/lib/seller-session";
import { listSellerOrders, parseSellerOrderTab, SELLER_ORDER_TABS } from "@/lib/seller-orders";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/datetime";
import { StatusBadge } from "@/components/orders/StatusBadge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pesanan — Seller Center LOKA" };
export const dynamic = "force-dynamic";

export default async function SellerOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { store } = await requireSeller();
  const tab = parseSellerOrderTab((await searchParams).tab);
  const orders = await listSellerOrders(store.id, tab);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Pesanan</h1>
      <nav aria-label="Status pesanan" className="flex gap-1 overflow-x-auto border-b border-border">
        {SELLER_ORDER_TABS.map((t) => (
          <Link
            key={t.value}
            href={`/seller/pesanan?tab=${t.value}`}
            aria-current={t.value === tab ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium",
              t.value === tab ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="rounded-card border border-border bg-surface p-8 text-center text-sm text-ink-2">Belum ada pesanan di tab ini.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/seller/pesanan/${o.id}`}
                className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm">{o.invoiceNumber}</span>
                  <StatusBadge status={o.status} />
                </div>
                <p className="text-sm font-medium">
                  {o.firstItem?.name ?? "Pesanan"}
                  {o.itemCount > 1 && <span className="font-normal text-ink-2"> +{o.itemCount - 1} produk lainnya</span>}
                </p>
                <p className="text-xs text-ink-2">
                  {o.recipientName} &middot; {o.courierName} {o.serviceName} &middot; {formatWib(o.createdAt)}
                </p>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs text-warning">{o.respondBy ? `Respons sebelum ${formatWib(o.respondBy)}` : ""}</span>
                  <span className="text-sm">
                    Pendapatan <span className="font-mono font-semibold tabular-nums">{formatRupiah(o.net)}</span>
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
