"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useCart } from "@/hooks/use-cart";
import { useUiStore } from "@/stores/ui-store";
import { formatRupiah } from "@/lib/money";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { CartStoreGroup } from "./CartStoreGroup";
import { CheckoutButton } from "./CheckoutButton";
import { EmptyCart } from "./EmptyCart";

export function CartDrawer({ userId }: { userId: string | null }) {
  const loggedIn = !!userId;
  const open = useUiStore((s) => s.cartOpen);
  const setOpen = useUiStore((s) => s.setCartOpen);
  const close = useUiStore((s) => s.closeCart);
  const { cart, isLoading } = useCart({ userId, enabled: loggedIn });

  return (
    <Sheet open={open && loggedIn} onOpenChange={setOpen}>
      <SheetContent side="right" showCloseButton={false} className="gap-0 bg-canvas p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="flex-row items-center justify-between border-b border-border bg-surface px-4 py-3">
          <div>
            <SheetTitle className="font-heading text-base font-semibold">Keranjang</SheetTitle>
            <SheetDescription className="sr-only">Barang di keranjang belanja kamu</SheetDescription>
          </div>
          <SheetClose
            aria-label="Tutup keranjang"
            className="inline-flex size-9 items-center justify-center rounded-control hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="size-5" aria-hidden />
          </SheetClose>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-4">
          {isLoading || !cart ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : cart.groups.length === 0 ? (
            <EmptyCart onNavigate={close} />
          ) : (
            <div className="flex flex-col gap-3">
              {cart.groups.map((g) => (
                <CartStoreGroup key={g.store.id} group={g} userId={userId!} onNavigate={close} />
              ))}
            </div>
          )}
        </div>
        {cart && cart.groups.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-border bg-surface p-4">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-ink-2">Subtotal</span>
              <span className="font-mono text-base font-semibold tabular-nums">{formatRupiah(cart.selectedSubtotal)}</span>
            </div>
            <CheckoutButton count={cart.selectedCount} onNavigate={close} />
            <Link
              href="/cart"
              onClick={close}
              className="text-center text-sm font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent"
            >
              Lihat Keranjang
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
