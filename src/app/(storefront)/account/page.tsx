import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "@/components/account/ProfileForm";
import { SignOutButton } from "@/components/layout/SignOutButton";

export const metadata: Metadata = { title: "Akun Saya — LOKA" };

export default async function AccountPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=/account");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, fullName: true, phone: true } });
  if (!user) redirect("/login?callbackUrl=/account");
  const hasStore = !!(await prisma.store.findUnique({ where: { ownerId: userId }, select: { id: true } }));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Akun Saya</h1>
      <nav aria-label="Menu akun" className="flex flex-wrap gap-2 text-sm">
        <Link href="/account/addresses" className="rounded-pill border border-border bg-surface px-4 py-2 font-medium hover:bg-muted">
          Alamat Saya
        </Link>
        <Link href="/orders" className="rounded-pill border border-border bg-surface px-4 py-2 font-medium hover:bg-muted">
          Pesanan Saya
        </Link>
        <Link
          href={hasStore ? "/seller" : "/seller/buka-toko"}
          className="rounded-pill border border-border bg-surface px-4 py-2 font-medium hover:bg-muted"
        >
          {hasStore ? "Seller Center" : "Buka Toko"}
        </Link>
      </nav>
      <section aria-label="Profil" className="rounded-card border border-border bg-surface p-6">
        <h2 className="mb-4 text-base font-semibold">Profil</h2>
        <ProfileForm email={user.email} fullName={user.fullName} phone={user.phone} />
      </section>
      <SignOutButton className="w-fit rounded-control border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-muted" />
    </div>
  );
}
