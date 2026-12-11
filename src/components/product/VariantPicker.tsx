"use client";

import { cn } from "@/lib/utils";

export type PickerVariant = {
  id: string;
  color: string | null;
  size: string | null;
  price: number;
  stock: number;
  isActive: boolean;
};

const SIZE_RANK = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL"];

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ra = SIZE_RANK.indexOf(a.toUpperCase());
    const rb = SIZE_RANK.indexOf(b.toUpperCase());
    if (ra >= 0 && rb >= 0) return ra - rb;
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
}

export function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

const pill =
  "relative inline-flex min-h-10 min-w-12 flex-col items-center justify-center rounded-pill border px-4 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2";

export function VariantPicker({
  variants,
  color,
  size,
  onColor,
  onSize,
}: {
  variants: PickerVariant[];
  color: string | null;
  size: string | null;
  onColor: (c: string) => void;
  onSize: (s: string) => void;
}) {
  const colors = uniq(variants.filter((v) => v.isActive && v.color).map((v) => v.color as string));
  const forColor = variants.filter((v) => colors.length === 0 || v.color === color);
  const sizes = sortSizes(uniq(forColor.filter((v) => v.size).map((v) => v.size as string)));

  return (
    <div className="flex flex-col gap-5">
      {colors.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">
            Warna{color && <span className="ml-2 font-normal text-ink-2">{color}</span>}
          </legend>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === color}
                onClick={() => onColor(c)}
                className={cn(pill, c === color ? "border-ink bg-ink text-white" : "border-border bg-surface text-ink hover:border-ink")}
              >
                {c}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {sizes.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Ukuran</legend>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => {
              const v = forColor.find((x) => x.size === s && x.isActive) ?? forColor.find((x) => x.size === s);
              const soldOut = !v || !v.isActive || v.stock <= 0;
              const low = !soldOut && v.stock <= 5;
              const selected = s === size && !soldOut;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={soldOut || (colors.length > 0 && !color)}
                  aria-pressed={selected}
                  onClick={() => onSize(s)}
                  className={cn(
                    pill,
                    selected ? "border-ink bg-ink text-white" : "border-border bg-surface text-ink hover:border-ink",
                    "disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-ink-2 disabled:opacity-70 disabled:hover:border-border",
                  )}
                >
                  <span className={soldOut ? "line-through" : undefined}>{s}</span>
                  {soldOut && <span className="text-[10px] font-normal leading-3">Habis</span>}
                  {low && <span className={cn("text-[10px] font-normal leading-3", selected ? "text-white" : "text-coral")}>Sisa {v.stock}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
