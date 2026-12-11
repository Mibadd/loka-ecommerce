"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatRupiah } from "@/lib/money";
import { CartApiError, useCart } from "@/hooks/use-cart";
import { useUiStore } from "@/stores/ui-store";
import { QuantityStepper } from "./QuantityStepper";
import { VariantPicker, sortSizes, uniq, type PickerVariant } from "./VariantPicker";

export function AddToCart({
  slug,
  variants,
  compareAtPrice,
  userId,
}: {
  slug: string;
  variants: PickerVariant[];
  compareAtPrice: number | null;
  userId: string | null;
}) {
  const loggedIn = !!userId;
  const router = useRouter();
  const openCart = useUiStore((s) => s.openCart);
  const { add } = useCart({ userId, enabled: false });

  const colors = uniq(variants.filter((v) => v.isActive && v.color).map((v) => v.color as string));
  const [colorPick, setColor] = useState<string | null>(null);
  const [sizePick, setSize] = useState<string | null>(null);
  const [qtyPick, setQty] = useState(1);
  const [busy, setBusy] = useState(false);

  const color = colorPick && colors.includes(colorPick) ? colorPick : colors.length === 1 ? colors[0] : null;
  const colorReady = colors.length === 0 || !!color;
  const forColor = colorReady ? variants.filter((v) => colors.length === 0 || v.color === color) : [];
  const sizes = sortSizes(uniq(forColor.filter((v) => v.size).map((v) => v.size as string)));
  const sizeOk = (s: string) => forColor.some((v) => v.size === s && v.isActive && v.stock > 0);
  const size = sizePick && sizes.includes(sizePick) && sizeOk(sizePick) ? sizePick : sizes.length === 1 && sizeOk(sizes[0]) ? sizes[0] : null;
  const sizeReady = sizes.length === 0 || !!size;

  const selected =
    colorReady && sizeReady
      ? forColor.find((v) => v.isActive && v.stock > 0 && (sizes.length === 0 || v.size === size))
      : undefined;

  const active = variants.filter((v) => v.isActive && v.stock > 0);
  const soldOutAll = active.length === 0;
  const qty = selected ? Math.min(Math.max(1, qtyPick), selected.stock) : 1;
  const price = selected?.price ?? (active.length ? Math.min(...active.map((v) => v.price)) : 0);
  const range = !selected && active.length > 0 && Math.max(...active.map((v) => v.price)) !== price;

  async function submit(thenCheckout: boolean) {
    if (!loggedIn) {
      router.push(`/login?callbackUrl=${encodeURIComponent(`/p/${slug}`)}`);
      return;
    }
    if (!selected) {
      toast.error(!colorReady ? "Pilih warna terlebih dahulu" : "Pilih ukuran terlebih dahulu");
      return;
    }
    setBusy(true);
    try {
      await add.mutateAsync({ variantId: selected.id, quantity: qty });
      if (thenCheckout) router.push("/checkout");
      else {
        openCart();
        toast.success("Ditambahkan ke keranjang");
      }
    } catch (e) {
      if (e instanceof CartApiError && e.status === 401) {
        router.push(`/login?callbackUrl=${encodeURIComponent(`/p/${slug}`)}`);
      } else {
        toast.error(e instanceof Error ? e.message : "Gagal menambahkan ke keranjang");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline gap-3">
        <p className="font-mono text-2xl font-semibold tabular-nums" aria-live="polite">
          {range && <span className="mr-1 text-sm font-normal text-ink-2">mulai</span>}
          {formatRupiah(price)}
        </p>
        {compareAtPrice && compareAtPrice > price && (
          <>
            <span className="font-mono text-sm tabular-nums text-ink-2 line-through">{formatRupiah(compareAtPrice)}</span>
            <span className="rounded-pill bg-coral px-2 py-0.5 text-[11px] font-semibold text-white">
              -{Math.round(((compareAtPrice - price) / compareAtPrice) * 100)}%
            </span>
          </>
        )}
      </div>

      <VariantPicker variants={variants} color={color} size={size} onColor={(c) => { setColor(c); setSize(null); }} onSize={setSize} />

      <div className="flex items-center gap-4">
        <span className="text-sm font-medium">Jumlah</span>
        <QuantityStepper value={qty} max={selected?.stock ?? 1} disabled={!selected} onChange={setQty} />
        {selected && <span className="text-xs text-ink-2">Stok: <span className="tabular-nums">{selected.stock}</span></span>}
      </div>

      {soldOutAll && <p className="text-sm font-medium text-danger">Stok produk ini sedang habis.</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={busy || soldOutAll}
          onClick={() => submit(false)}
          className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control border border-accent px-5 text-sm font-semibold text-accent hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Tambah ke Keranjang
        </button>
        <button
          type="button"
          disabled={busy || soldOutAll}
          onClick={() => submit(true)}
          className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Beli Sekarang
        </button>
      </div>
    </div>
  );
}
