import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { listAddresses } from "@/lib/addresses";
import { buildCheckoutQuote } from "@/lib/checkout";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";
import { pickDefaultShipping } from "@/components/checkout/defaults";

export const metadata: Metadata = { title: "Checkout — LOKA" };

export default async function CheckoutPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=/checkout");

  const addresses = await listAddresses(userId);
  const first = await buildCheckoutQuote(userId, {});
  if (first.groups.length === 0) redirect("/cart");
  const shipping = pickDefaultShipping(first.groups);
  const quote = Object.keys(shipping).length
    ? await buildCheckoutQuote(userId, { addressId: first.address?.id, shipping })
    : first;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Checkout</h1>
      <CheckoutClient userId={userId} initialQuote={quote} initialShipping={shipping} addresses={addresses} />
    </div>
  );
}
