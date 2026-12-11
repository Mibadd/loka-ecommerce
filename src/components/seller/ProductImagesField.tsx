"use client";

import { ArrowDown, ArrowUp, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageUploadField } from "./ImageUploadField";

export type ProductImage = { url: string; isPrimary: boolean };

const MAX_IMAGES = 8;

/** 1-8 product photos: upload, reorder with up/down buttons, pick the primary, remove. */
export function ProductImagesField({
  images,
  onChange,
  error,
}: {
  images: ProductImage[];
  onChange: (update: (prev: ProductImage[]) => ProductImage[]) => void;
  error?: string;
}) {
  const withPrimary = (list: ProductImage[]) =>
    list.length > 0 && !list.some((i) => i.isPrimary) ? list.map((i, n) => ({ ...i, isPrimary: n === 0 })) : list;

  const move = (from: number, to: number) =>
    onChange((prev) => {
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((img, i) => (
            <li key={img.url} className="flex flex-col gap-2 rounded-control border border-border p-2">
              <div className="relative aspect-square overflow-hidden rounded-control bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={`Foto produk ${i + 1}`} className="size-full object-cover" />
                {img.isPrimary && (
                  <span className="absolute left-1 top-1 rounded-control bg-accent px-1.5 py-0.5 text-[11px] font-medium text-white">
                    Utama
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Geser foto ${i + 1} ke atas`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Geser foto ${i + 1} ke bawah`} disabled={i === images.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Jadikan foto ${i + 1} foto utama`}
                  aria-pressed={img.isPrimary}
                  onClick={() => onChange((prev) => prev.map((x, n) => ({ ...x, isPrimary: n === i })))}
                >
                  <Star className={img.isPrimary ? "fill-warning text-warning" : ""} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Hapus foto ${i + 1}`}
                  onClick={() => onChange((prev) => withPrimary(prev.filter((x) => x.url !== img.url)))}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {images.length < MAX_IMAGES ? (
        <ImageUploadField
          label={`Tambah foto (${images.length}/${MAX_IMAGES})`}
          purpose="product"
          value={null}
          onChange={(url) => {
            if (url) onChange((prev) => (prev.length >= MAX_IMAGES ? prev : withPrimary([...prev, { url, isPrimary: prev.length === 0 }])));
          }}
        />
      ) : (
        <p className="text-sm text-ink-2">Batas {MAX_IMAGES} foto tercapai.</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
