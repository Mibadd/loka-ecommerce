import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin, Star } from "lucide-react";
import { getStore, searchProducts } from "@/lib/catalog";
import { ProductGrid } from "@/components/product/ProductGrid";
import { TierBadge } from "@/components/product/TierBadge";

export default async function StorePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ slug }, { page }] = await Promise.all([params, searchParams]);
  const store = await getStore(slug);
  if (!store) notFound();
  const pageNum = Math.min(10000, Math.max(1, Math.floor(Number(page) || 1)));
  const result = await searchProducts({ store: slug, page: pageNum });
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col overflow-hidden rounded-card border border-border bg-surface">
        {store.bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.bannerUrl} alt="" className="h-32 w-full object-cover md:h-48" />
        )}
        <div className="flex flex-col gap-3 p-5 md:p-8">
        <div className="flex flex-wrap items-center gap-3">
          {store.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logoUrl} alt={`Logo ${store.name}`} className="size-14 rounded-full border border-border object-cover" />
          )}
          <h1 className="text-2xl font-bold md:text-3xl">{store.name}</h1>
          <TierBadge tier={store.tier} />
        </div>
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <MapPin className="size-4" aria-hidden /> {store.city}, {store.province}
          <span aria-hidden>&middot;</span>
          <Star className="size-4 fill-current text-warning" aria-hidden />
          <span className="tabular-nums">{store.rating.toFixed(1)}</span>
        </p>
        {store.description && <p className="max-w-2xl text-sm text-ink-2">{store.description}</p>}
        </div>
      </header>
      <section aria-labelledby="produk-toko">
        <h2 id="produk-toko" className="mb-4 text-xl font-bold">Produk <span className="text-ink-2 tabular-nums">({result.total})</span></h2>
        {result.items.length === 0 ? (
          <p className="rounded-card border border-border bg-surface px-6 py-16 text-center text-ink-2">Belum ada produk.</p>
        ) : (
          <ProductGrid products={result.items} />
        )}
        {lastPage > 1 && (
          <nav aria-label="Halaman" className="mt-8 flex items-center justify-between text-sm">
            {result.page > 1 ? (
              <Link href={`/toko/${slug}?page=${result.page - 1}`} className="rounded-control border border-border px-4 py-2 hover:bg-muted">Sebelumnya</Link>
            ) : <span />}
            <span className="text-ink-2 tabular-nums">{result.page} / {lastPage}</span>
            {result.page < lastPage ? (
              <Link href={`/toko/${slug}?page=${result.page + 1}`} className="rounded-control border border-border px-4 py-2 hover:bg-muted">Berikutnya</Link>
            ) : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}
