import type { CheckoutQuote } from "@/lib/checkout";
import { formatRupiah } from "@/lib/money";

export function summarize(quote: CheckoutQuote) {
  let subtotal = 0;
  let shipping = 0;
  let storeDiscount = 0;
  let platformDiscount = 0;
  let shippingDiscount = 0;
  for (const g of quote.groups) {
    subtotal += g.items.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    shipping += g.selectedShipping?.cost ?? 0;
    if (g.priced) {
      storeDiscount += g.priced.storeDiscount;
      platformDiscount += g.priced.platformDiscount;
      shippingDiscount += g.priced.shippingDiscount;
    }
  }
  return { subtotal, shipping, storeDiscount, platformDiscount, shippingDiscount };
}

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

export function SummaryCard({ quote, children }: { quote: CheckoutQuote; children?: React.ReactNode }) {
  const s = summarize(quote);
  return (
    <section aria-label="Ringkasan pembayaran" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">Ringkasan Pembayaran</h2>
      <dl className="flex flex-col gap-2">
        <Row label="Subtotal" value={s.subtotal} />
        <Row label="Ongkos kirim" value={s.shipping} />
        <Row label="Diskon toko" value={s.storeDiscount} negative />
        <Row label="Diskon platform" value={s.platformDiscount} negative />
        <Row label="Potongan ongkir" value={s.shippingDiscount} negative />
      </dl>
      <div className="flex items-baseline justify-between border-t border-border pt-3">
        <span className="text-sm font-semibold">Total</span>
        <span className="font-mono text-lg font-semibold tabular-nums" aria-live="polite">
          {formatRupiah(quote.grandTotal)}
        </span>
      </div>
      {children}
    </section>
  );
}
