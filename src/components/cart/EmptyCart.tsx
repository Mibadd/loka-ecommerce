import Link from "next/link";
import { ShoppingBag } from "lucide-react";

export function EmptyCart({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <ShoppingBag className="size-10 text-ink-2" aria-hidden />
      <p className="font-heading text-lg font-semibold">Keranjang kamu masih kosong</p>
      <Link
        href="/search"
        onClick={onNavigate}
        className="inline-flex h-10 items-center rounded-control bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Mulai Belanja
      </Link>
    </div>
  );
}
