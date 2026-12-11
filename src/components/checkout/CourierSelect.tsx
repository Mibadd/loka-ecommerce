"use client";

import type { ShippingOption } from "@/lib/shipping-simulator";
import type { ShippingChoice } from "@/lib/checkout";
import { formatRupiah } from "@/lib/money";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const keyOf = (o: { courierCode: string; service: string }) => `${o.courierCode}:${o.service}`;

export function CourierSelect({
  storeName,
  options,
  value,
  onChange,
}: {
  storeName: string;
  options: ShippingOption[];
  value: ShippingChoice | null;
  onChange: (c: ShippingChoice) => void;
}) {
  if (options.length === 0) {
    return <p className="text-sm text-ink-2">Pilih alamat pengiriman untuk melihat kurir.</p>;
  }
  return (
    <RadioGroup
      aria-label={`Pilih kurir untuk ${storeName}`}
      value={value ? keyOf(value) : null}
      onValueChange={(v) => {
        const o = options.find((x) => keyOf(x) === v);
        if (o) onChange({ courierCode: o.courierCode, service: o.service });
      }}
      className="gap-2"
    >
      {options.map((o) => {
        const id = `${storeName}-${keyOf(o)}`;
        const checked = value ? keyOf(value) === keyOf(o) : false;
        return (
          <label
            key={keyOf(o)}
            htmlFor={id}
            className={`flex cursor-pointer items-center gap-3 rounded-control border p-3 text-sm focus-within:ring-2 focus-within:ring-accent ${
              checked ? "border-accent bg-muted" : "border-border"
            }`}
          >
            <RadioGroupItem id={id} value={keyOf(o)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">
                {o.courierName} <span className="font-normal text-ink-2">{o.serviceName}</span>
              </span>
              <span className="text-xs text-ink-2">Estimasi {o.etd}</span>
            </span>
            <span className="font-mono font-medium tabular-nums">{formatRupiah(o.cost)}</span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
