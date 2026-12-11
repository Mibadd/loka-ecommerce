import Image from "next/image";
import Link from "next/link";
import type { OrderSummary } from "@/lib/orders";
import { formatRupiah } from "@/lib/money";
import { StatusBadge } from "./StatusBadge";

export function OrderCard({ order }: { order: OrderSummary }) {
  const href = order.status === "PENDING_PAYMENT" && order.paymentId ? `/payment/${order.paymentId}` : `/orders/${order.id}`;
  const more = order.itemCount - 1;
  return (
    <li className="rounded-card border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{order.storeName}</p>
          <p className="truncate font-mono text-xs text-ink-2">{order.invoiceNumber}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>
      <Link href={href} className="flex gap-3 p-4 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-accent">
        <div className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-control bg-muted">
          {order.firstItem?.imageUrl && (
            <Image src={order.firstItem.imageUrl} alt={order.firstItem.name} fill sizes="56px" className="object-cover" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
          <p className="line-clamp-2 font-medium">{order.firstItem?.name}</p>
          {order.firstItem?.variantLabel && <p className="text-xs text-ink-2">{order.firstItem.variantLabel}</p>}
          <p className="text-xs text-ink-2">
            <span className="tabular-nums">{order.firstItem?.quantity}</span> barang
            {more > 0 && <span> &middot; +{more} produk lainnya</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-between text-sm">
          <span className="text-xs text-ink-2">Total</span>
          <span className="font-mono font-semibold tabular-nums">{formatRupiah(order.total)}</span>
          {order.status === "PENDING_PAYMENT" && <span className="text-xs font-medium text-accent">Bayar</span>}
        </div>
      </Link>
    </li>
  );
}
