"use client";

import { Minus, Plus } from "lucide-react";

export function QuantityStepper({
  value,
  max,
  onChange,
  disabled = false,
  label = "Jumlah",
}: {
  value: number;
  max: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  label?: string;
}) {
  const btn =
    "inline-flex size-8 items-center justify-center rounded-control text-ink hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-control border border-border bg-surface">
      <button type="button" className={btn} aria-label="Kurangi jumlah" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <span className="min-w-8 text-center font-mono text-sm tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={btn} aria-label="Tambah jumlah" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
