import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getCart } from "@/lib/cart";
import { CartPageClient } from "@/components/cart/CartPageClient";

export const metadata: Metadata = { title: "Keranjang — LOKA" };

export default async function CartPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=/cart");
  const cart = await getCart(userId);
  return (
    <div className="flex flex-col gap-6 pb-40 lg:pb-0">
      <h1 className="text-2xl font-bold">Keranjang</h1>
      <CartPageClient initialCart={cart} userId={userId} />
    </div>
  );
}
