import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getOrderForUser, type OrderDetail } from "@/lib/orders";
import { formatRupiah } from "@/lib/money";
import { StatusBadge, statusLabel } from "@/components/orders/StatusBadge";
import { TrackingTimeline } from "@/components/orders/TrackingTimeline";
import { ConfirmReceivedButton } from "@/components/orders/ConfirmReceivedButton";
import { ReviewDialog } from "@/components/orders/ReviewDialog";
import { DemoOrderControls } from "@/components/orders/DemoOrderControls";
import { formatWib } from "@/lib/datetime";

export const metadata: Metadata = { title: "Detail Pesanan — LOKA" };

function Row({ label, value, negative }: { label: string; value: number; negative?: boolean }) {
  if (negative && value === 0) return null;
  return (
    <div className="flex items-baseline justify-between text-sm">
      <dt className="text-ink-2">{label}</dt>
      <dd className={`font-mono tabular-nums ${negative ? "text-success" : ""}`}>
        {negative ? `-${formatRupiah(value)}` : formatRupiah(value)}
      </dd>
    </div>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(`/orders/${id}`)}`);

  let o: OrderDetail;
  try {
    o = await getOrderForUser(userId, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const history = [...o.statusHistory].reverse();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/orders" className="text-sm text-ink-2 hover:underline">
        &larr; Semua pesanan
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Detail Pesanan</h1>
          <p className="font-mono text-sm text-ink-2">{o.invoiceNumber}</p>
          <p className="text-xs text-ink-2">{formatWib(o.createdAt)}</p>
        </div>
        <StatusBadge status={o.status} />
      </header>

      {o.status === "PENDING_PAYMENT" && o.paymentId && (
        <Link
          href={`/payment/${o.paymentId}`}
          className="inline-flex h-11 items-center justify-center rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          Lanjutkan Pembayaran
        </Link>
      )}

      {o.status === "CANCELLED" && o.cancelReason && (
        <p className="rounded-card border border-danger/40 bg-danger/10 p-3 text-sm">
          Dibatalkan: {o.cancelReason}.
          {o.refundAmount > 0 && (
            <>
              {" "}
              Dana <span className="font-mono tabular-nums">{formatRupiah(o.refundAmount)}</span> dikembalikan ke
              pembeli (simulasi).
            </>
          )}
        </p>
      )}

      {o.canConfirm && (
        <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
          {o.status === "DELIVERED" && o.autoCompleteAt && (
            <p className="text-sm text-ink-2">Selesai otomatis pada {formatWib(o.autoCompleteAt)}</p>
          )}
          <div>
            <ConfirmReceivedButton orderId={o.id} />
          </div>
        </div>
      )}

      {o.tracking && <TrackingTimeline {...o.tracking} />}

      {o.demo && <DemoOrderControls orderId={o.id} status={o.status} />}

      <section aria-label="Produk" className="rounded-card border border-border bg-surface">
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
          <Link href={`/toko/${o.storeSlug}`} className="hover:underline">
            {o.storeName}
          </Link>
        </h2>
        <ul className="divide-y divide-border px-4">
          {o.items.map((i) => (
            <li key={i.id} className="flex gap-3 py-3 text-sm">
              <div className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-control bg-muted">
                {i.imageUrl && <Image src={i.imageUrl} alt={i.name} fill sizes="56px" className="object-cover" />}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="line-clamp-2 font-medium">{i.name}</p>
                {i.variantLabel && <p className="text-xs text-ink-2">{i.variantLabel}</p>}
                <p className="text-xs text-ink-2">
                  <span className="tabular-nums">{i.quantity}</span> &times;{" "}
                  <span className="font-mono tabular-nums">{formatRupiah(i.unitPrice)}</span>
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <p className="font-mono font-medium tabular-nums">{formatRupiah(i.subtotal)}</p>
                {i.canReview && <ReviewDialog orderItemId={i.id} productName={i.name} />}
                {i.reviewId && <p className="text-xs text-success">Sudah diulas</p>}
              </div>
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
          {o.note && <p className="text-ink-2">Catatan: {o.note}</p>}
        </section>

        <section aria-label="Rincian pembayaran" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Rincian Pembayaran</h2>
          <dl className="flex flex-col gap-2">
            <Row label="Subtotal" value={o.subtotal} />
            <Row label="Ongkos kirim" value={o.shippingCost} />
            <Row label="Diskon toko" value={o.storeDiscount} negative />
            <Row label="Diskon platform" value={o.platformDiscount} negative />
            <Row label="Potongan ongkir" value={o.shippingDiscount} negative />
          </dl>
          <div className="flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-sm font-semibold">Total</span>
            <span className="font-mono text-lg font-semibold tabular-nums">{formatRupiah(o.total)}</span>
          </div>
        </section>
      </div>

      <section aria-label="Riwayat status" className="rounded-card border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Riwayat Status</h2>
        <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
          {history.map((h, idx) => (
            <li key={`${idx}-${h.at}-${h.status}`} className="relative text-sm">
              <span
                aria-hidden
                className={`absolute -left-[1.6rem] top-1 size-2.5 rounded-full ${idx === 0 ? "bg-accent" : "bg-border"}`}
              />
              <p className={idx === 0 ? "font-semibold" : "text-ink-2"}>{statusLabel(h.status)}</p>
              <p className="text-xs text-ink-2">{formatWib(h.at)}</p>
              {h.note && <p className="text-xs text-ink-2">{h.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
