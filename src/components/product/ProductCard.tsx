import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { formatRupiah } from "@/lib/money";
import type { ProductCardData } from "@/lib/catalog";

function label(p: ProductCardData): { text: string; className: string } | null {
  if (p.compareAtPrice && p.compareAtPrice > p.price) {
    const pct = Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100);
    return { text: `-${pct}%`, className: "bg-coral text-white" };
  }
  if (p.storeTier === "OFFICIAL_STORE") return { text: "Official", className: "bg-accent text-white" };
  return null;
}

export function ProductCard({ product: p, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const tag = label(p);
  return (
    <Link
      href={`/p/${p.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-muted">
        <Image
          src={p.imageUrl}
          alt={p.name}
          fill
          priority={priority}
          sizes="(min-width:1024px) 25vw, (min-width:768px) 33vw, 50vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {tag && (
          <span className={`absolute left-2 top-2 rounded-pill px-2 py-0.5 text-[11px] font-semibold ${tag.className}`}>
            {tag.text}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] font-sans text-sm font-medium tracking-normal text-ink">{p.name}</h3>
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-sm font-medium tabular-nums text-ink">{formatRupiah(p.price)}</span>
          {p.compareAtPrice && p.compareAtPrice > p.price && (
            <span className="font-mono text-xs tabular-nums text-ink-2 line-through">{formatRupiah(p.compareAtPrice)}</span>
          )}
        </div>
        <p className="truncate text-xs text-ink-2">{p.storeName} &middot; {p.city}</p>
        <p className="flex items-center gap-1 text-xs text-ink-2">
          <Star className="size-3 fill-current text-warning" aria-hidden />
          <span className="tabular-nums">{p.rating.toFixed(1)}</span>
          <span aria-hidden>&middot;</span>
          <span className="tabular-nums">{p.soldCount.toLocaleString("id-ID")} terjual</span>
        </p>
      </div>
    </Link>
  );
}
