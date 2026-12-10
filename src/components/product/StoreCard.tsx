import Link from "next/link";
import { MapPin, Star } from "lucide-react";
import type { StoreSummary } from "@/lib/catalog";
import { TierBadge } from "./TierBadge";

export function StoreCard({ store }: { store: StoreSummary }) {
  return (
    <Link
      href={`/toko/${store.slug}`}
      className="flex h-full flex-col gap-2 rounded-card border border-border bg-surface p-4 hover:border-accent focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-semibold">{store.name}</h3>
        <TierBadge tier={store.tier} />
      </div>
      <p className="flex items-center gap-1 text-xs text-ink-2">
        <MapPin className="size-3" aria-hidden /> {store.city}
        <span aria-hidden>&middot;</span>
        <Star className="size-3 fill-current text-warning" aria-hidden /> <span className="tabular-nums">{store.rating.toFixed(1)}</span>
      </p>
      {store.description && <p className="line-clamp-2 text-sm text-ink-2">{store.description}</p>}
    </Link>
  );
}
