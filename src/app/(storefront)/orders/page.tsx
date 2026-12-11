import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { listOrders, ORDER_TABS, parseOrderTab } from "@/lib/orders";
import { OrderCard } from "@/components/orders/OrderCard";

export const metadata: Metadata = { title: "Pesanan Saya — LOKA" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=/orders");
  const tab = parseOrderTab((await searchParams).tab);
  const orders = await listOrders(userId, tab);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Pesanan Saya</h1>
      <nav aria-label="Status pesanan" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        <ul className="flex gap-1 border-b border-border">
          {ORDER_TABS.map((t) => (
            <li key={t.value}>
              <Link
                href={`/orders?tab=${t.value}`}
                aria-current={t.value === tab ? "page" : undefined}
                className={`-mb-px inline-block whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent ${
                  t.value === tab ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {orders.length === 0 ? (
        <p className="rounded-card border border-border bg-surface px-6 py-12 text-center text-sm text-ink-2">
          Belum ada pesanan di tab ini.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </ul>
      )}
    </div>
  );
}
