"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Address } from "@prisma/client";
import type { CheckoutQuote, ShippingChoice } from "@/lib/checkout";
import type { PricingError } from "@/lib/pricing";
import { formatRupiah } from "@/lib/money";
import { cartKey } from "@/hooks/use-cart";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AddressPicker } from "./AddressPicker";
import { CourierSelect } from "./CourierSelect";
import { VoucherInput } from "./VoucherInput";
import { SummaryCard } from "./SummaryCard";
import { pickDefaultShipping } from "./defaults";

type FormState = {
  addressId: string | undefined;
  shipping: Record<string, ShippingChoice>;
  storeVoucherCodes: Record<string, string>;
  platformVoucherCode: string;
};
type StockIssue = { variantId: string; name: string; requested: number; available: number };
type TotalChange = { previous: number; current: number };

const compact = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

async function postQuote(s: FormState): Promise<CheckoutQuote> {
  const res = await fetch("/api/checkout/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      addressId: s.addressId,
      shipping: s.shipping,
      storeVoucherCodes: compact(s.storeVoucherCodes),
      platformVoucherCode: s.platformVoucherCode || undefined,
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message ?? "Gagal memuat ringkasan checkout");
  return json as CheckoutQuote;
}

export function CheckoutClient({
  userId,
  initialQuote,
  initialShipping,
  addresses: initialAddresses,
}: {
  userId: string;
  initialQuote: CheckoutQuote;
  initialShipping: Record<string, ShippingChoice>;
  addresses: Address[];
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [quote, setQuote] = useState(initialQuote);
  const [addresses, setAddresses] = useState(initialAddresses);
  const [form, setForm] = useState<FormState>({
    addressId: initialQuote.address?.id,
    shipping: initialShipping,
    storeVoucherCodes: {},
    platformVoucherCode: "",
  });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stockIssues, setStockIssues] = useState<StockIssue[] | null>(null);
  const [voucherErrors, setVoucherErrors] = useState<PricingError[] | null>(null);
  const [totalChange, setTotalChange] = useState<TotalChange | null>(null);
  const seq = useRef(0);
  const submitLock = useRef(false);

  async function requote(next: FormState) {
    const id = ++seq.current;
    setLoading(true);
    setTotalChange(null); // any change of courier/voucher/address supersedes the notice
    try {
      let state = next;
      let q = await postQuote(state);
      const fixed = pickDefaultShipping(q.groups, state.shipping);
      const changed = q.groups.some((g) => {
        const a = fixed[g.store.id];
        const b = state.shipping[g.store.id];
        return a && (!b || a.courierCode !== b.courierCode || a.service !== b.service);
      });
      if (changed) {
        state = { ...state, shipping: fixed };
        q = await postQuote(state);
      }
      if (id !== seq.current) return;
      setForm(state);
      setQuote(q);
      setVoucherErrors(null);
      setStockIssues(null);
    } catch (e) {
      if (id === seq.current) toast.error(e instanceof Error ? e.message : "Gagal memuat ringkasan checkout");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }

  const errors = voucherErrors ?? quote.errors;
  const errorsFor = (code: string) => errors.filter((e) => e.code.toUpperCase() === code.toUpperCase() && code).map((e) => e.reason);
  const knownCodes = new Set([form.platformVoucherCode, ...Object.values(form.storeVoucherCodes)].map((c) => c.toUpperCase()));
  const strayErrors = errors.filter((e) => !knownCodes.has(e.code.toUpperCase())).map((e) => e.reason);

  const allCouriers = quote.groups.length > 0 && quote.groups.every((g) => g.selectedShipping);
  const canPay = !!quote.address && allCouriers && errors.length === 0 && !submitting && !loading;

  async function pay() {
    if (submitLock.current || !quote.address) return;
    submitLock.current = true;
    setSubmitting(true);
    setStockIssues(null);
    setTotalChange(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addressId: quote.address.id,
          shipping: form.shipping,
          notes: compact(notes),
          storeVoucherCodes: compact(form.storeVoucherCodes),
          platformVoucherCode: form.platformVoucherCode || undefined,
          // The server refuses (TOTAL_CHANGED) if its total differs from what is on screen.
          expectedGrandTotal: quote.grandTotal,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        await qc.invalidateQueries({ queryKey: cartKey(userId) });
        router.push(`/payment/${json.paymentId}`);
        return; // keep the button locked while navigating
      }
      switch (json?.code) {
        case "OUT_OF_STOCK":
          setStockIssues(json.details as StockIssue[]);
          break;
        case "TOTAL_CHANGED":
          await requote(form);
          setTotalChange(json.details as TotalChange);
          break;
        case "CHECKOUT_BUSY":
          toast.error("Sedang ramai, silakan coba lagi");
          break;
        case "VOUCHER_INVALID":
          toast.error("Ada voucher yang tidak bisa dipakai");
          // Bring the summary in line with the server, then keep the server's voucher errors shown.
          await requote(form);
          setVoucherErrors(Array.isArray(json.details) ? (json.details as PricingError[]) : null);
          break;
        case "EMPTY":
          toast.error(json.message);
          router.push("/cart");
          break;
        case "INVALID_ADDRESS":
        case "INVALID_SHIPPING":
          toast.error(json.message);
          void requote(form);
          break;
        default:
          toast.error(json?.message ?? "Gagal membuat pesanan, coba lagi");
      }
    } catch {
      toast.error("Koneksi bermasalah, coba lagi");
    }
    submitLock.current = false;
    setSubmitting(false);
  }

  const selectAddress = (a: Address) => void requote({ ...form, addressId: a.id });
  const createdAddress = (a: Address) => {
    setAddresses((list) => [...list, a]);
    void requote({ ...form, addressId: a.id });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <div className="flex flex-col gap-4">
        <AddressPicker addresses={addresses} selected={quote.address} onSelect={selectAddress} onCreated={createdAddress} />

        {stockIssues && (
          <div role="alert" className="rounded-card border border-danger/40 bg-danger/5 p-4 text-sm">
            <p className="font-semibold text-danger">Stok tidak mencukupi</p>
            <ul className="mt-2 flex flex-col gap-1">
              {stockIssues.map((i) => (
                <li key={i.variantId}>
                  {i.name}: diminta <span className="tabular-nums">{i.requested}</span>, tersedia{" "}
                  <span className="tabular-nums">{i.available}</span>
                </li>
              ))}
            </ul>
            <Link href="/cart" className="mt-3 inline-block font-medium text-accent hover:underline">
              Kembali ke Keranjang
            </Link>
          </div>
        )}

        {quote.groups.map((g) => {
          const storeCode = form.storeVoucherCodes[g.store.id] ?? "";
          return (
            <section key={g.store.id} aria-label={`Toko ${g.store.name}`} className="rounded-card border border-border bg-surface">
              <header className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold">{g.store.name}</h2>
                <span className="text-xs text-ink-2">{g.store.city}</span>
              </header>
              <ul className="divide-y divide-border px-4">
                {g.items.map((l) => (
                  <li key={l.id} className="flex gap-3 py-3">
                    <div className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-control bg-muted">
                      {l.imageUrl && <Image src={l.imageUrl} alt={l.productName} fill sizes="56px" className="object-cover" />}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                      <p className="line-clamp-2 font-medium">{l.productName}</p>
                      {l.variantLabel && <p className="text-xs text-ink-2">{l.variantLabel}</p>}
                      <p className="text-xs text-ink-2">
                        <span className="tabular-nums">{l.quantity}</span> &times;{" "}
                        <span className="font-mono tabular-nums">{formatRupiah(l.unitPrice)}</span>
                      </p>
                    </div>
                    <p className="font-mono text-sm font-medium tabular-nums">{formatRupiah(l.unitPrice * l.quantity)}</p>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col gap-4 border-t border-border p-4">
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">Pengiriman</h3>
                  <CourierSelect
                    storeName={g.store.name}
                    options={g.shippingOptions}
                    value={form.shipping[g.store.id] ?? null}
                    onChange={(c) => void requote({ ...form, shipping: { ...form.shipping, [g.store.id]: c } })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`note-${g.store.id}`} className="text-sm font-medium">
                    Catatan untuk toko <span className="font-normal text-ink-2">(opsional)</span>
                  </label>
                  <Textarea
                    id={`note-${g.store.id}`}
                    maxLength={200}
                    rows={2}
                    value={notes[g.store.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [g.store.id]: e.target.value }))}
                    placeholder="Contoh: tolong dibungkus rapi"
                    className="rounded-control"
                  />
                  <p className="text-right text-xs tabular-nums text-ink-2">{(notes[g.store.id] ?? "").length}/200</p>
                </div>
                <VoucherInput
                  label={`Voucher ${g.store.name}`}
                  applied={storeCode}
                  errors={errorsFor(storeCode)}
                  disabled={loading || submitting}
                  onApply={(code) =>
                    void requote({ ...form, storeVoucherCodes: { ...form.storeVoucherCodes, [g.store.id]: code } })
                  }
                />
              </div>
            </section>
          );
        })}

        <div className="rounded-card border border-border bg-surface p-4">
          <VoucherInput
            label="Voucher LOKA"
            applied={form.platformVoucherCode}
            errors={[...errorsFor(form.platformVoucherCode), ...strayErrors]}
            disabled={loading || submitting}
            onApply={(code) => void requote({ ...form, platformVoucherCode: code })}
          />
        </div>
      </div>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-24 lg:h-fit">
        <SummaryCard quote={quote}>
          {!allCouriers && quote.address && <p className="text-xs text-ink-2">Pilih kurir untuk setiap toko.</p>}
          {errors.length > 0 && <p className="text-xs text-danger">Perbaiki atau hapus voucher yang tidak valid.</p>}
          {totalChange && (
            <p role="alert" className="rounded-control border border-warning/40 bg-warning/5 p-3 text-xs text-ink">
              Total pembayaran berubah dari{" "}
              <span className="font-mono font-medium tabular-nums">{formatRupiah(totalChange.previous)}</span> menjadi{" "}
              <span className="font-mono font-medium tabular-nums">{formatRupiah(totalChange.current)}</span> karena ada barang
              yang habis atau harga berubah. Periksa lalu tekan Bayar lagi.
            </p>
          )}
          <Button
            onClick={pay}
            disabled={!canPay}
            aria-busy={submitting}
            className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover"
          >
            {submitting ? "Memproses..." : "Bayar Sekarang"}
          </Button>
        </SummaryCard>
      </aside>
    </div>
  );
}
