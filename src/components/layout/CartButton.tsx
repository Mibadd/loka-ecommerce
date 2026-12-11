"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/hooks/use-cart";
import { useUiStore } from "@/stores/ui-store";

const cls =
  "relative hidden size-10 items-center justify-center rounded-control hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent md:inline-flex";

export function CartButton({ userId, initialCount }: { userId: string | null; initialCount: number }) {
  const loggedIn = !!userId;
  const pathname = usePathname();
  const openCart = useUiStore((s) => s.openCart);
  const { cart } = useCart({ userId, enabled: loggedIn });
  const count = loggedIn ? (cart?.totalCount ?? initialCount) : 0;
  const label = count > 0 ? `Keranjang, ${count} barang` : "Keranjang";

  const icon = (
    <>
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 && (
        <span className="absolute right-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-pill bg-coral px-1 text-[10px] font-semibold leading-4 text-white">
          {count}
        </span>
      )}
    </>
  );

  if (!loggedIn) {
    return (
      <Link href={`/login?callbackUrl=${encodeURIComponent(pathname || "/")}`} aria-label={label} className={cls}>
        {icon}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={openCart} className={cls}>
      {icon}
    </button>
  );
}
