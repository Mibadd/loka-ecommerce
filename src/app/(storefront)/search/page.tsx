import type { Metadata } from "next";
import Link from "next/link";
import { getFacetOptions, searchProducts, type SearchParams } from "@/lib/catalog";
import { ProductGrid } from "@/components/product/ProductGrid";
import { FilterSheet, FilterSidebar, SortSelect, type FilterValues } from "@/components/search/FilterSheet";

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter(Boolean);
const clamp = (n: number | undefined, max: number) => (n === undefined ? undefined : Math.min(max, n));
const num = (v: string | string[] | undefined) => {
  const s = first(v);
  if (s === undefined || s.trim() === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
};
const SORTS = ["newest", "bestseller", "price_asc", "price_desc"] as const;

const TITLE_MAX = 60;
const SUFFIX = " — LOKA";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Raw> }): Promise<Metadata> {
  const q = first((await searchParams).q)?.replace(/\s+/g, " ").trim();
  if (!q) return { title: `Cari Produk${SUFFIX}` };
  // Whole title stays within 60 characters; long queries are cut with an ellipsis.
  const room = TITLE_MAX - `Hasil untuk ""${SUFFIX}`.length;
  const shown = q.length > room ? `${q.slice(0, room - 1).trimEnd()}…` : q;
  return { title: `Hasil untuk "${shown}"${SUFFIX}` };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const sortRaw = first(raw.sort);
  const sort = SORTS.find((s) => s === sortRaw);
  const params: SearchParams = {
    q: first(raw.q)?.trim() || undefined,
    category: first(raw.category) || undefined,
    minPrice: clamp(num(raw.minPrice), 2_147_483_647),
    maxPrice: clamp(num(raw.maxPrice), 2_147_483_647),
    minRating: clamp(num(raw.minRating), 5),
    sizes: list(raw.sizes),
    colors: list(raw.colors),
    cities: list(raw.cities),
    sort,
    page: Math.min(10000, Math.max(1, num(raw.page) ?? 1)),
  };
  const [result, facets] = await Promise.all([searchProducts(params), getFacetOptions()]);
  const value: FilterValues = {
    q: params.q, category: params.category, minPrice: params.minPrice, maxPrice: params.maxPrice,
    minRating: params.minRating, sizes: params.sizes ?? [], colors: params.colors ?? [], cities: params.cities ?? [], sort,
  };

  const href = (page: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(raw)) {
      if (k === "page" || v === undefined) continue;
      (Array.isArray(v) ? v : [v]).forEach((x) => sp.append(k, x));
    }
    sp.set("page", String(page));
    return `/search?${sp.toString()}`;
  };
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{params.q ? `Hasil untuk "${params.q}"` : "Semua Produk"}</h1>
          <p className="text-sm text-ink-2"><span className="tabular-nums">{result.total}</span> produk</p>
        </div>
        <div className="flex items-center gap-2">
          <FilterSheet facets={facets} value={value} />
          <SortSelect value={value} />
        </div>
      </header>
      <div className="flex gap-8">
        <FilterSidebar facets={facets} value={value} />
        <div className="min-w-0 flex-1">
          {result.items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface px-6 py-16 text-center">
              <p className="text-lg font-semibold">Produk tidak ditemukan</p>
              <p className="text-sm text-ink-2">Coba kata kunci lain atau ubah filter pencarianmu.</p>
              <Link href="/search" className="text-sm font-medium text-accent hover:underline">Lihat semua produk</Link>
            </div>
          ) : (
            <ProductGrid products={result.items} />
          )}
          {lastPage > 1 && (
            <nav aria-label="Halaman" className="mt-8 flex items-center justify-between text-sm">
              {result.page > 1 ? (
                <Link href={href(result.page - 1)} className="rounded-control border border-border px-4 py-2 hover:bg-muted">Sebelumnya</Link>
              ) : <span />}
              <span className="text-ink-2 tabular-nums">{result.page} / {lastPage}</span>
              {result.page < lastPage ? (
                <Link href={href(result.page + 1)} className="rounded-control border border-border px-4 py-2 hover:bg-muted">Berikutnya</Link>
              ) : <span />}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
