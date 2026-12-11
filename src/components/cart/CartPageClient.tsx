"use client";

import type { CartView } from "@/lib/cart";
import { useCart } from "@/hooks/use-cart";
import { formatRupiah } from "@/lib/money";
import { CartStoreGroup } from "./CartStoreGroup";
import { CheckoutButton } from "./CheckoutButton";
import { EmptyCart } from "./EmptyCart";

export function CartPageClient({ initialCart, userId }: { initialCart: CartView; userId: string }) {
  const { cart = initialCart } = useCart({ userId, initialData: initialCart });
  if (cart.groups.length === 0) {
    return (
      <div className="rounded-card border border-border bg-surface">
        <EmptyCart />
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-4">
        {cart.groups.map((g) => (
          <CartStoreGroup key={g.store.id} group={g} userId={userId} />
        ))}
      </div>
      <aside
        aria-label="Ringkasan belanja"
        className="fixed inset-x-0 bottom-[3.75rem] z-30 flex flex-col gap-3 border-t border-border bg-surface p-4 md:bottom-0 lg:sticky lg:top-24 lg:bottom-auto lg:h-fit lg:rounded-card lg:border"
      >
        <h2 className="hidden text-base font-semibold lg:block">Ringkasan belanja</h2>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-ink-2">Subtotal ({cart.selectedCount} barang)</span>
          <span className="font-mono text-base font-semibold tabular-nums">{formatRupiah(cart.selectedSubtotal)}</span>
        </div>
        <CheckoutButton count={cart.selectedCount} />
      </aside>
    </div>
  );
}
