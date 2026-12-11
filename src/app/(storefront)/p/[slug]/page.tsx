import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Star } from "lucide-react";
import { auth } from "@/lib/auth";
import { listAddresses } from "@/lib/addresses";
import { getProductDetail } from "@/lib/catalog";
import { Gallery } from "@/components/product/Gallery";
import { AddToCart } from "@/components/product/AddToCart";
import { ShippingEstimate, DEFAULT_DEST } from "@/components/product/ShippingEstimate";
import { SizeChart } from "@/components/product/SizeChart";
import { hasApparelSizes } from "@/lib/sizes";
import { ReviewList } from "@/components/product/ReviewList";
import { TierBadge } from "@/components/product/TierBadge";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductDetail(slug);
  if (!p) return { title: "Produk tidak ditemukan — LOKA" };
  const image = p.images[0]?.url;
  return {
    title: `${p.name} — LOKA`,
    description: p.description?.slice(0, 160) ?? `${p.name} dari ${p.store.name}`,
    openGraph: { title: `${p.name} — LOKA`, images: image ? [{ url: image }] : undefined },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductDetail(slug);
  if (!product) notFound();

  const session = await auth();
  const userId = session?.user?.id;
  const addr = userId ? (await listAddresses(userId))[0] : undefined;
  const dest = addr ? { city: addr.city, province: addr.province } : DEFAULT_DEST;

  return (
    <div className="flex flex-col gap-10">
      <nav aria-label="Breadcrumb" className="text-xs text-ink-2">
        <Link href="/" className="hover:underline">Beranda</Link>
        <span aria-hidden> / </span>
        <Link href={`/search?category=${product.category.slug}`} className="hover:underline">{product.category.name}</Link>
      </nav>

      <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
        <Gallery key={product.slug} images={product.images} alt={product.name} />

        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold md:text-3xl">{product.name}</h1>
            <p className="flex items-center gap-2 text-sm text-ink-2">
              <Star className="size-4 fill-current text-warning" aria-hidden />
              <span className="tabular-nums">{product.rating.toFixed(1)}</span>
              <span aria-hidden>&middot;</span>
              <span className="tabular-nums">{product.soldCount.toLocaleString("id-ID")} terjual</span>
            </p>
          </header>

          <AddToCart
            key={product.slug}
            slug={product.slug}
            variants={product.variants}
            compareAtPrice={product.compareAtPrice}
            userId={userId ?? null}
          />

          <ShippingEstimate
            origin={{ city: product.store.city, province: product.store.province }}
            dest={dest}
            weightGram={product.weightGram}
            isDefaultDest={!addr}
            loggedIn={!!userId}
          />

          <Link
            href={`/toko/${product.store.slug}`}
            className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold">{product.store.name}</span>
                <TierBadge tier={product.store.tier} />
              </span>
              <span className="flex items-center gap-1 text-xs text-ink-2">
                <MapPin className="size-3.5" aria-hidden /> {product.store.city}
              </span>
            </div>
          </Link>
        </div>
      </div>

      <section aria-labelledby="deskripsi" className="grid gap-6 md:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-3">
          <h2 id="deskripsi" className="text-lg font-bold">Deskripsi</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink-2">
            {product.description || "Belum ada deskripsi."}
          </p>
        </div>
        {hasApparelSizes(product.variants.map((v) => v.size)) && <SizeChart categorySlug={product.category.slug} />}
      </section>

      <section aria-labelledby="ulasan" className="flex flex-col gap-3">
        <h2 id="ulasan" className="text-lg font-bold">Ulasan</h2>
        <ReviewList
          key={product.slug}
          slug={product.slug}
          average={product.rating}
          count={product.ratingCount}
          initial={product.reviews.items}
          initialCursor={product.reviews.nextCursor}
        />
      </section>
    </div>
  );
}
