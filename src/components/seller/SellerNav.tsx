"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ExternalLink, LayoutDashboard, PackageSearch, ReceiptText, Settings, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/seller", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/seller/pesanan", label: "Pesanan", Icon: ReceiptText },
  { href: "/seller/produk", label: "Produk", Icon: PackageSearch },
  { href: "/seller/keuangan", label: "Keuangan", Icon: Wallet },
  { href: "/seller/pengaturan", label: "Pengaturan", Icon: Settings },
];

const itemCls = "flex shrink-0 items-center gap-2 rounded-control px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent";

export function SellerNav({ storeSlug }: { storeSlug: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu Seller Center" className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
      {LINKS.map(({ href, label, Icon }) => {
        const active = href === "/seller" ? pathname === "/seller" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(itemCls, active ? "bg-accent text-white" : "text-ink-2 hover:bg-muted hover:text-ink")}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
      <span className="hidden md:my-2 md:block md:border-t md:border-border" aria-hidden />
      <Link href={`/toko/${storeSlug}`} className={cn(itemCls, "text-ink-2 hover:bg-muted hover:text-ink")}>
        <ExternalLink className="size-4" aria-hidden />
        Lihat toko
      </Link>
      <Link href="/" className={cn(itemCls, "text-ink-2 hover:bg-muted hover:text-ink")}>
        <ArrowLeft className="size-4" aria-hidden />
        Kembali belanja
      </Link>
    </nav>
  );
}
