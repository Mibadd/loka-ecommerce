import Link from "next/link";
import { ShoppingBag, User } from "lucide-react";
import { auth, signOut } from "@/lib/auth";
import { getCart } from "@/lib/cart";
import { Logo } from "./Logo";
import { SearchBox } from "@/components/search/SearchBox";

export async function Navbar() {
  const session = await auth();
  const userId = session?.user?.id;
  const count = userId ? (await getCart(userId)).totalCount : 0;
  const name = session?.user?.name ?? "Akun";

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:gap-6 md:px-6">
        <Logo />
        <div className="min-w-0 flex-1 md:mx-auto md:max-w-xl">
          <SearchBox />
        </div>
        <nav aria-label="Akun dan keranjang" className="flex items-center gap-1">
          <Link
            href="/cart"
            aria-label={count > 0 ? `Keranjang, ${count} barang` : "Keranjang"}
            className="relative hidden size-10 items-center justify-center rounded-control hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent md:inline-flex"
          >
            <ShoppingBag className="size-5" aria-hidden />
            {count > 0 && (
              <span className="absolute right-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-pill bg-coral px-1 text-[10px] font-semibold leading-4 text-white">
                {count}
              </span>
            )}
          </Link>
          {userId ? (
            <details className="group relative hidden md:block">
              <summary
                aria-label={`Menu akun ${name}`}
                className="inline-flex size-10 cursor-pointer list-none items-center justify-center rounded-control hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden"
              >
                <User className="size-5" aria-hidden />
              </summary>
              <div className="absolute right-0 top-11 w-48 overflow-hidden rounded-card border border-border bg-surface text-sm">
                <p className="truncate px-3 py-2 font-medium">{name}</p>
                <Link href="/account" className="block px-3 py-2 hover:bg-muted">Akun Saya</Link>
                <Link href="/orders" className="block px-3 py-2 hover:bg-muted">Pesanan</Link>
                <form
                  action={async () => {
                    "use server";
                    await signOut({ redirectTo: "/" });
                  }}
                >
                  <button type="submit" className="block w-full px-3 py-2 text-left hover:bg-muted">Keluar</button>
                </form>
              </div>
            </details>
          ) : (
            <Link
              href="/login"
              className="hidden h-10 items-center rounded-control bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 md:inline-flex"
            >
              Masuk
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
