import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getSellerStore } from "@/lib/seller-session";
import { SellerNav } from "@/components/seller/SellerNav";

export default async function SellerCenterLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=%2Fseller");
  let store;
  try {
    store = await getSellerStore(userId);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_SELLER") redirect("/seller/buka-toko");
    throw e;
  }
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 md:px-6">
          <span className="font-heading text-lg font-bold">LOKA Seller Center</span>
          <span className="truncate text-sm text-ink-2">{store.name}</span>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 md:flex-row md:gap-8 md:px-6 md:py-8">
        <aside className="md:w-56 md:shrink-0">
          <div className="rounded-card border border-border bg-surface p-2 md:sticky md:top-6">
            <SellerNav storeSlug={store.slug} />
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
