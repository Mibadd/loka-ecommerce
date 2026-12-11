import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/lib/seller-session";
import { AppError } from "@/lib/errors";
import { getSellerOrder, type SellerOrderDetail } from "@/lib/seller-orders";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/datetime";
import { StatusBadge, statusLabel } from "@/components/orders/StatusBadge";
import { TrackingTimeline } from "@/components/orders/TrackingTimeline";
import { DemoOrderControls } from "@/components/orders/DemoOrderControls";
import { SellerOrderActions } from "@/components/seller/SellerOrderActions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Detail Pesanan — Seller Center LOKA" };
export const dynamic = "force-dynamic";

function Row({ label, value, negative }: { label: string; value: number; negative?: boolean }) {
  if (negative && value === 0) return null;
  return (
    <div className="flex items-baseline justify-between text-sm">
      <dt className="text-ink-2">{label}</dt>
      <dd className="font-mono tabular-nums">{negative ? `-${formatRupiah(value)}` : formatRupiah(value)}</dd>
    </div>
  );
}

export default async function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { store } = await requireSeller();
  let o: SellerOrderDetail;
  try {
    o = await getSellerOrder(store.id, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const history = [...o.history].reverse();
  const printable = o.status === "PROCESSING" || o.status === "SHIPPED" || o.status === "DELIVERED" || o.status === "COMPLETED";
  return (
    <div className="flex flex-col gap-4">
      <Link href="/seller/pesanan" className="text-sm text-ink-2 hover:underline">
        &larr; Semua pesanan
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold">Detail Pesanan</h1>
          <p className="font-mono text-sm text-ink-2">{o.invoiceNumber}</p>
          <p className="text-xs text-ink-2">Dipesan {formatWib(o.createdAt)}</p>
        </div>
        <StatusBadge status={o.status} />
      </header>

      {o.respondBy && (
        <p className="rounded-card border border-warning/40 bg-warning/10 p-3 text-sm">
          Respons sebelum <strong>{formatWib(o.respondBy)}</strong>. Pesanan dibatalkan otomatis jika tidak direspons.
        </p>
      )}
      {o.status === "CANCELLED" && o.cancelReason && (
        <p className="rounded-card border border-danger/40 bg-danger/10 p-3 text-sm">Dibatalkan: {o.cancelReason}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <SellerOrderActions orderId={o.id} canAccept={o.canAccept} canShip={o.canShip} />
        {printable && (
          <Link
            href={`/seller/pesanan/${o.id}/label`}
            target="_blank"
            className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-control px-4")}
          >
            Cetak Label
          </Link>
        )}
      </div>

      <section aria-label="Produk" className="rounded-card border border-border bg-surface">
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Produk</h2>
        <ul className="divide-y divide-border px-4">
          {o.items.map((i) => (
            <li key={i.id} className="flex gap-3 py-3 text-sm">
              <div className="size-14 shrink-0 overflow-hidden rounded-control border border-border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.imageUrl && <img src={i.imageUrl} alt={i.name} className="size-full object-cover" />}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="line-clamp-2 font-medium">{i.name}</p>
                {i.variantLabel && <p className="text-xs text-ink-2">{i.variantLabel}</p>}
                <p className="text-xs text-ink-2">
                  <span className="tabular-nums">{i.quantity}</span> &times;{" "}
                  <span className="font-mono tabular-nums">{formatRupiah(i.unitPrice)}</span>
                </p>
              </div>
              <p className="font-mono font-medium tabular-nums">{formatRupiah(i.subtotal)}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label="Pengiriman" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Pengiriman</h2>
          <p>
            {o.courierName} {o.serviceName}
          </p>
          <p className="font-medium">
            {o.address.recipientName} <span className="font-normal text-ink-2">&middot; {o.address.phone}</span>
          </p>
          <p className="text-ink-2">
            {o.address.fullAddress}, {o.address.district}, {o.address.city}, {o.address.province} {o.address.postalCode}
          </p>
          {o.note && <p className="text-ink-2">Catatan pembeli: {o.note}</p>}
        </section>
        <section aria-label="Rincian pendapatan" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Rincian Pendapatan</h2>
          <dl className="flex flex-col gap-2">
            <Row label="Subtotal produk" value={o.money.subtotal} />
            <Row label="Diskon toko" value={o.money.storeDiscount} negative />
            <Row label="Biaya platform" value={o.money.platformFee} negative />
          </dl>
          <div className="flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-sm font-semibold">Pendapatan bersih</span>
            <span className="font-mono text-lg font-semibold tabular-nums">{formatRupiah(o.money.net)}</span>
          </div>
        </section>
      </div>

      {o.tracking && <TrackingTimeline {...o.tracking} />}
      {o.demo && <DemoOrderControls orderId={o.id} status={o.status} />}

      <section aria-label="Riwayat status" className="rounded-card border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Riwayat Status</h2>
        <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
          {history.map((h, idx) => (
            <li key={`${idx}-${h.at}-${h.status}`} className="relative text-sm">
              <span aria-hidden className={`absolute -left-[1.6rem] top-1 size-2.5 rounded-full ${idx === 0 ? "bg-accent" : "bg-border"}`} />
              <p className={idx === 0 ? "font-semibold" : "text-ink-2"}>{statusLabel(h.status)}</p>
              {h.note && <p className="text-xs text-ink-2">{h.note}</p>}
              <p className="text-xs text-ink-2">{formatWib(h.at)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
