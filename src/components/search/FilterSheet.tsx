"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export type FilterFacets = {
  categories: { slug: string; name: string }[];
  sizes: string[];
  colors: string[];
  cities: string[];
};

export type FilterValues = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sizes: string[];
  colors: string[];
  cities: string[];
  minRating?: number;
  sort?: string;
};

function buildUrl(base: string, v: FilterValues): string {
  const sp = new URLSearchParams();
  if (v.q) sp.set("q", v.q);
  if (v.category) sp.set("category", v.category);
  if (v.minPrice != null) sp.set("minPrice", String(v.minPrice));
  if (v.maxPrice != null) sp.set("maxPrice", String(v.maxPrice));
  if (v.minRating != null) sp.set("minRating", String(v.minRating));
  v.sizes.forEach((s) => sp.append("sizes", s));
  v.colors.forEach((s) => sp.append("colors", s));
  v.cities.forEach((s) => sp.append("cities", s));
  if (v.sort) sp.set("sort", v.sort);
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
const numOrUndef = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Math.max(0, Math.floor(Number(s))));

const inputCls =
  "h-9 w-full rounded-control border border-border bg-surface px-3 text-sm focus-visible:ring-2 focus-visible:ring-accent";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2 border-b border-border pb-4">
      <legend className="mb-2 font-heading text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function CheckList({ id, items, selected, onToggle }: { id: string; items: string[]; selected: string[]; onToggle: (s: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((it, i) => (
        <label
          key={it}
          htmlFor={`${id}-${i}`}
          className={`cursor-pointer rounded-pill border px-3 py-1 text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
            selected.includes(it) ? "border-accent bg-accent text-white" : "border-border bg-surface text-ink"
          }`}
        >
          <input id={`${id}-${i}`} type="checkbox" className="sr-only" checked={selected.includes(it)} onChange={() => onToggle(it)} />
          {it}
        </label>
      ))}
    </div>
  );
}

function FilterForm({ id, facets, value, onDone }: { id: string; facets: FilterFacets; value: FilterValues; onDone?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<FilterValues>(value);
  const [min, setMin] = useState(value.minPrice?.toString() ?? "");
  const [max, setMax] = useState(value.maxPrice?.toString() ?? "");

  function apply(e: React.FormEvent) {
    e.preventDefault();
    router.push(buildUrl("/search", { ...v, minPrice: numOrUndef(min), maxPrice: numOrUndef(max) }));
    onDone?.();
  }
  function reset() {
    router.push(buildUrl("/search", { q: value.q, sort: value.sort, sizes: [], colors: [], cities: [] }));
    onDone?.();
  }

  return (
    <form onSubmit={apply} className="flex flex-col gap-4">
      <Group title="Kategori">
        <select
          aria-label="Kategori"
          value={v.category ?? ""}
          onChange={(e) => setV({ ...v, category: e.target.value || undefined })}
          className={inputCls}
        >
          <option value="">Semua kategori</option>
          {facets.categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </Group>
      <Group title="Harga (Rp)">
        <div className="flex items-center gap-2">
          <input aria-label="Harga minimum" inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          <span aria-hidden className="text-ink-2">-</span>
          <input aria-label="Harga maksimum" inputMode="numeric" placeholder="Maks" value={max} onChange={(e) => setMax(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
        </div>
      </Group>
      {facets.sizes.length > 0 && (
        <Group title="Ukuran">
          <CheckList id={`${id}-size`} items={facets.sizes} selected={v.sizes} onToggle={(s) => setV({ ...v, sizes: toggle(v.sizes, s) })} />
        </Group>
      )}
      {facets.colors.length > 0 && (
        <Group title="Warna">
          <CheckList id={`${id}-color`} items={facets.colors} selected={v.colors} onToggle={(s) => setV({ ...v, colors: toggle(v.colors, s) })} />
        </Group>
      )}
      <Group title="Rating">
        <select
          aria-label="Rating minimum"
          value={v.minRating ?? ""}
          onChange={(e) => setV({ ...v, minRating: e.target.value ? Number(e.target.value) : undefined })}
          className={inputCls}
        >
          <option value="">Semua rating</option>
          <option value="4">4 ke atas</option>
          <option value="4.5">4,5 ke atas</option>
        </select>
      </Group>
      {facets.cities.length > 0 && (
        <Group title="Lokasi toko">
          <CheckList id={`${id}-city`} items={facets.cities} selected={v.cities} onToggle={(s) => setV({ ...v, cities: toggle(v.cities, s) })} />
        </Group>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-10 flex-1 rounded-control bg-accent text-white hover:bg-accent-hover">Terapkan</Button>
        <Button type="button" variant="outline" onClick={reset} className="h-10 rounded-control">Atur Ulang</Button>
      </div>
    </form>
  );
}

export function FilterSheet({ facets, value }: { facets: FilterFacets; value: FilterValues }) {
  const [open, setOpen] = useState(false);
  const key = JSON.stringify(value);
  return (
    <>
      <div className="lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={<Button type="button" variant="outline" className="h-10 rounded-control" aria-label="Buka filter" />}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            Filter
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Filter</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-6">
              <FilterForm key={key} id="m" facets={facets} value={value} onDone={() => setOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

export function FilterSidebar({ facets, value }: { facets: FilterFacets; value: FilterValues }) {
  return (
    <aside aria-label="Filter produk" className="hidden w-64 shrink-0 lg:block">
      <FilterForm key={JSON.stringify(value)} id="d" facets={facets} value={value} />
    </aside>
  );
}

export function SortSelect({ value }: { value: FilterValues }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      <span className="hidden sm:inline">Urutkan</span>
      <select
        aria-label="Urutkan produk"
        value={value.sort ?? "bestseller"}
        onChange={(e) => router.push(buildUrl("/search", { ...value, sort: e.target.value }))}
        className="h-10 rounded-control border border-border bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-accent"
      >
        <option value="bestseller">Terlaris</option>
        <option value="newest">Terbaru</option>
        <option value="price_asc">Harga Terendah</option>
        <option value="price_desc">Harga Tertinggi</option>
      </select>
    </label>
  );
}
