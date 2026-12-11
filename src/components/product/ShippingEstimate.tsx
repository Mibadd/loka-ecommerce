import Link from "next/link";
import { Truck } from "lucide-react";
import { getShippingOptions } from "@/lib/shipping-simulator";
import { formatRupiah } from "@/lib/money";

export type Place = { city: string; province: string };
export const DEFAULT_DEST: Place = { city: "Jakarta Pusat", province: "DKI Jakarta" };

export function ShippingEstimate({
  origin,
  dest,
  weightGram,
  isDefaultDest,
  loggedIn = false,
}: {
  origin: Place;
  dest: Place;
  weightGram: number;
  isDefaultDest: boolean;
  loggedIn?: boolean;
}) {
  const reg = getShippingOptions({ origin, dest, weightGram })
    .filter((o) => o.service === "REG")
    .sort((a, b) => a.cost - b.cost)[0];
  if (!reg) return null;
  return (
    <div className="flex items-start gap-3 rounded-card border border-border bg-surface p-4 text-sm">
      <Truck className="mt-0.5 size-5 shrink-0 text-ink-2" aria-hidden />
      <div className="flex flex-col gap-0.5">
        <p>
          Ongkir mulai <span className="font-mono font-semibold tabular-nums">{formatRupiah(reg.cost)}</span> ke{" "}
          <span className="font-medium">{dest.city}</span>
        </p>
        <p className="text-xs text-ink-2">
          {reg.courierName} Reguler &middot; estimasi {reg.etd} &middot; dikirim dari {origin.city}
          {isDefaultDest && !loggedIn && " (tujuan contoh, masuk untuk memakai alamatmu)"}
        </p>
        {isDefaultDest && loggedIn && (
          <Link href="/account/addresses" className="text-xs font-medium text-accent hover:underline">
            Tambahkan alamat untuk estimasi akurat
          </Link>
        )}
      </div>
    </div>
  );
}
