"use client";

import Image from "next/image";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import type { CartGroup, CartLine } from "@/lib/cart";
import { formatRupiah } from "@/lib/money";
import { useCart } from "@/hooks/use-cart";
import { Checkbox } from "@/components/ui/checkbox";
import { QuantityStepper } from "@/components/product/QuantityStepper";
import { TierBadge } from "@/components/product/TierBadge";
import type { StoreTier } from "@prisma/client";

function CartLineRow({ line, userId, onNavigate }: { line: CartLine; userId: string; onNavigate?: () => void }) {
  const { update, remove } = useCart({ userId, enabled: false });
  const unavailable = !line.isAvailable;
  return (
    <li className="flex gap-3 py-3">
      <Checkbox
        aria-label={`Pilih ${line.productName}`}
        className="mt-1"
        checked={line.isSelected}
        disabled={unavailable}
        onCheckedChange={(checked) => update.mutate({ id: line.id, isSelected: checked })}
      />
      <Link
        href={`/p/${line.productSlug}`}
        onClick={onNavigate}
        className={`relative aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-control bg-muted ${unavailable ? "opacity-50" : ""}`}
      >
        {line.imageUrl && <Image src={line.imageUrl} alt={line.productName} fill sizes="64px" className="object-cover" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={`/p/${line.productSlug}`}
          onClick={onNavigate}
          className={`line-clamp-2 text-sm font-medium hover:underline ${unavailable ? "text-ink-2" : "text-ink"}`}
        >
          {line.productName}
        </Link>
        {line.variantLabel && <p className="text-xs text-ink-2">{line.variantLabel}</p>}
        <div className={`flex flex-wrap items-baseline gap-x-2 ${unavailable ? "opacity-60" : ""}`}>
          <span className="font-mono text-sm font-medium tabular-nums">{formatRupiah(line.unitPrice)}</span>
          {line.compareAtPrice && line.compareAtPrice > line.unitPrice && (
            <span className="font-mono text-xs tabular-nums text-ink-2 line-through">{formatRupiah(line.compareAtPrice)}</span>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          {unavailable ? (
            <span className="text-xs font-medium text-danger">Tidak tersedia</span>
          ) : (
            <div className="flex items-center gap-2">
              <QuantityStepper
                value={line.quantity}
                max={line.stock}
                label={`Jumlah ${line.productName}`}
                onChange={(q) => update.mutate({ id: line.id, quantity: q })}
              />
              {line.stock <= 5 && <span className="text-xs text-coral">Sisa {line.stock}</span>}
            </div>
          )}
          <button
            type="button"
            aria-label={`Hapus ${line.productName}`}
            title="Hapus"
            onClick={() => remove.mutate({ id: line.id })}
            className="inline-flex size-8 items-center justify-center rounded-control text-ink-2 hover:bg-muted hover:text-danger focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </li>
  );
}

export function CartStoreGroup({ group, userId, onNavigate }: { group: CartGroup; userId: string; onNavigate?: () => void }) {
  const { toggleStore } = useCart({ userId, enabled: false });
  const available = group.items.filter((l) => l.isAvailable);
  const selected = available.filter((l) => l.isSelected).length;
  const all = available.length > 0 && selected === available.length;
  return (
    <section aria-label={`Toko ${group.store.name}`} className="rounded-card border border-border bg-surface px-4">
      <header className="flex items-center gap-3 border-b border-border py-3">
        <Checkbox
          aria-label={`Pilih semua dari ${group.store.name}`}
          checked={all}
          indeterminate={selected > 0 && !all}
          disabled={available.length === 0}
          onCheckedChange={(checked) => toggleStore.mutate({ storeId: group.store.id, isSelected: checked })}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <Link href={`/toko/${group.store.slug}`} onClick={onNavigate} className="truncate text-sm font-semibold hover:underline">
            {group.store.name}
          </Link>
          <span className="truncate text-xs text-ink-2">{group.store.city}</span>
        </div>
        <TierBadge tier={group.store.tier as StoreTier} />
      </header>
      <ul className="divide-y divide-border">
        {group.items.map((l) => (
          <CartLineRow key={l.id} line={l} userId={userId} onNavigate={onNavigate} />
        ))}
      </ul>
    </section>
  );
}
