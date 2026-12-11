"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type GalleryImage = { id: string; url: string };

export function Gallery({ images, alt }: { images: GalleryImage[]; alt: string }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [full, setFull] = useState(false);
  const pointer = useRef<string>("mouse");
  const list = images.length ? images : [{ id: "fallback", url: "/assets/brand/loka-icon.svg" }];
  const current = list[Math.min(active, list.length - 1)];

  function onMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  }

  return (
    <div className="flex flex-col gap-3 md:flex-row-reverse">
      <button
        type="button"
        aria-label="Perbesar gambar"
        onPointerDown={(e) => (pointer.current = e.pointerType)}
        onPointerMove={onMove}
        onPointerLeave={() => setZoom(null)}
        onClick={() => {
          if (pointer.current !== "mouse") setFull(true);
        }}
        className="relative aspect-[3/4] w-full overflow-hidden rounded-card border border-border bg-muted focus-visible:ring-2 focus-visible:ring-accent md:flex-1 md:cursor-zoom-in"
      >
        <Image
          src={current.url}
          alt={alt}
          fill
          priority
          sizes="(min-width:1024px) 40vw, (min-width:768px) 50vw, 100vw"
          className="object-cover transition-transform duration-150"
          style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
        />
      </button>

      {list.length > 1 && (
        <ul className="flex gap-2 md:w-16 md:flex-col" aria-label="Pilih gambar">
          {list.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                aria-label={`Gambar ${i + 1}`}
                aria-current={i === active}
                onClick={() => setActive(i)}
                className={`relative block aspect-[3/4] w-16 overflow-hidden rounded-control border bg-muted focus-visible:ring-2 focus-visible:ring-accent ${
                  i === active ? "border-ink" : "border-border"
                }`}
              >
                <Image src={img.url} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent
          showCloseButton={false}
          className="inset-0 h-dvh max-w-none translate-x-0 translate-y-0 rounded-none bg-black p-0 sm:max-w-none"
        >
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <DialogDescription className="sr-only">Tampilan penuh gambar produk</DialogDescription>
          <div className="relative h-full w-full">
            <Image src={current.url} alt={alt} fill sizes="100vw" className="object-contain" />
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setFull(false)}
            className="absolute right-3 top-3 inline-flex size-10 items-center justify-center rounded-pill bg-white/90 text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="size-5" aria-hidden />
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
