import Image from "next/image";
import Link from "next/link";
import { getHomeData } from "@/lib/catalog";
import { ProductGrid } from "@/components/product/ProductGrid";
import { StoreCard } from "@/components/product/StoreCard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { categories, curated, bestsellers, officialStores } = await getHomeData();
  return (
    <div className="flex flex-col gap-12">
      <section aria-label="Banner utama" className="overflow-hidden rounded-card border border-border bg-muted">
        <div className="relative aspect-[16/9] w-full">
          <Image
            src="/assets/brand/loka-hero-banner.jpg"
            alt="Koleksi LOKA"
            fill
            priority
            sizes="(min-width:1280px) 1216px, 100vw"
            className="object-cover"
          />
          <div className="absolute inset-y-0 left-0 hidden w-1/2 flex-col justify-center gap-4 pl-8 lg:pl-12 md:flex">
            <HeroCopy />
          </div>
        </div>
        <div className="flex flex-col gap-3 p-5 md:hidden">
          <HeroCopy />
        </div>
      </section>

      <nav aria-label="Kategori" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        <ul className="flex gap-2 md:flex-wrap">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/search?category=${c.slug}`}
                className="inline-flex h-10 items-center whitespace-nowrap rounded-pill border border-border bg-surface px-4 text-sm font-medium hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {curated.length > 0 && (
        <section aria-labelledby="curated">
          <SectionTitle id="curated" title="Curated Drop" href="/search?sort=newest" />
          <ProductGrid products={curated} />
        </section>
      )}

      <section aria-labelledby="terlaris">
        <SectionTitle id="terlaris" title="Terlaris" href="/search?sort=bestseller" />
        <ProductGrid products={bestsellers} />
      </section>

      <section aria-labelledby="toko">
        <SectionTitle id="toko" title="Toko Pilihan" />
        <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
          {officialStores.map((s) => (
            <li key={s.id}>
              <StoreCard store={s} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function HeroCopy() {
  return (
    <>
      <h1 className="max-w-md text-2xl font-bold leading-tight text-ink md:text-3xl lg:text-5xl">Simple finds. Modern everyday.</h1>
      <p className="max-w-sm text-sm text-ink-2 md:text-base">Belanja kurasi dari brand lokal favoritmu.</p>
      <Link
        href="/search"
        className="inline-flex h-11 w-fit items-center rounded-control bg-accent px-6 text-sm font-medium text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Mulai Belanja
      </Link>
    </>
  );
}

function SectionTitle({ id, title, href }: { id: string; title: string; href?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 id={id} className="text-xl font-bold md:text-2xl">{title}</h2>
      {href && (
        <Link href={href} className="text-sm font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent">
          Lihat semua
        </Link>
      )}
    </div>
  );
}
