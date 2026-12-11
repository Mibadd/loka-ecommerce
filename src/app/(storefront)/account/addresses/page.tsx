import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { listAddresses } from "@/lib/addresses";
import { AddressesManager } from "@/components/account/AddressesManager";

export const metadata: Metadata = { title: "Alamat Saya — LOKA" };

export default async function AddressesPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=/account/addresses");
  const addresses = await listAddresses(userId);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/account" className="text-sm text-ink-2 hover:underline">
          &larr; Akun
        </Link>
        <h1 className="text-2xl font-bold">Alamat Saya</h1>
      </div>
      <AddressesManager addresses={addresses} />
    </div>
  );
}
