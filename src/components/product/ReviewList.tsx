"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatWibDate } from "@/lib/datetime";
import type { ReviewView } from "@/lib/reviews";

function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} dari 5 bintang`} className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={`size-4 ${n <= value ? "fill-current text-warning" : "text-border"}`} />
      ))}
    </span>
  );
}

export function ReviewList({
  slug,
  average,
  count,
  initial,
  initialCursor,
}: {
  slug: string;
  average: number;
  count: number;
  initial: ReviewView[];
  initialCursor: string | null;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [busy, setBusy] = useState(false);

  async function more() {
    if (!cursor) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(slug)}/reviews?cursor=${encodeURIComponent(cursor)}`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        toast.error(json?.message ?? "Gagal memuat ulasan");
        return;
      }
      setItems((prev) => [...prev, ...json.items]);
      setCursor(json.nextCursor);
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {count > 0 && (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <Star className="size-5 fill-current text-warning" aria-hidden />
          <span className="text-lg font-bold text-ink tabular-nums">{average.toFixed(1)}</span>
          <span>dari 5 &middot; <span className="tabular-nums">{count.toLocaleString("id-ID")}</span> ulasan</span>
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-card border border-border bg-surface px-6 py-10 text-center text-sm text-ink-2">{count > 0 ? "Belum ada ulasan tertulis." : "Belum ada ulasan"}</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface px-4">
          {items.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Stars value={r.rating} />
                <span className="font-medium">{r.authorName}</span>
                <span className="text-xs text-ink-2">{formatWibDate(r.createdAt)}</span>
              </div>
              {r.variantLabel && <p className="text-xs text-ink-2">Varian: {r.variantLabel}</p>}
              {r.comment && <p className="whitespace-pre-line leading-relaxed">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <Button variant="outline" disabled={busy} onClick={more} className="self-center">
          {busy ? "Memuat..." : "Muat lebih banyak"}
        </Button>
      )}
    </div>
  );
}
