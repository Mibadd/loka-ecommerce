"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Search, ShoppingBag, ReceiptText, User } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Beranda", Icon: Home },
  { href: "/search", label: "Cari", Icon: Search },
  { href: "/cart", label: "Keranjang", Icon: ShoppingBag },
  { href: "/orders", label: "Pesanan", Icon: ReceiptText },
  { href: "/account", label: "Akun", Icon: User },
];

export function BottomTabBar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigasi utama" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface md:hidden">
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 py-2 text-[11px] font-medium focus-visible:ring-2 focus-visible:ring-accent",
                  active ? "text-accent" : "text-ink-2",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
