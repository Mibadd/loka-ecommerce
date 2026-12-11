import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OpenStoreForm } from "@/components/seller/OpenStoreForm";

export const metadata: Metadata = { title: "Buka Toko — LOKA" };

export default async function OpenStorePage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?callbackUrl=%2Fseller%2Fbuka-toko");
  const existing = await prisma.store.findUnique({ where: { ownerId: userId }, select: { id: true } });
  if (existing) redirect("/seller");
  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-ink md:py-12">
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        <Link href="/account" className="text-sm text-ink-2 hover:underline">
          &larr; Akun
        </Link>
        <div>
          <h1 className="font-heading text-2xl font-bold">Buka Toko</h1>
          <p className="mt-1 text-sm text-ink-2">Isi data dasar tokomu. Logo, banner, dan rekening bank bisa dilengkapi nanti di Pengaturan.</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-5 md:p-6">
          <OpenStoreForm />
        </div>
      </div>
    </div>
  );
}
