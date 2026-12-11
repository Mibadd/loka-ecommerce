import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/lib/seller-session";
import { getWalletSummary, listLedger, MIN_WITHDRAWAL } from "@/lib/wallet";
import { advanceDueForStore } from "@/lib/seller-orders";
import { formatRupiah } from "@/lib/money";
import { StatCard } from "@/components/seller/StatCard";
import { LedgerTable } from "@/components/seller/LedgerTable";
import { WithdrawDialog } from "@/components/seller/WithdrawDialog";

export const metadata: Metadata = { title: "Keuangan — Seller Center LOKA" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function SellerFinancePage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const { store } = await requireSeller();
  const raw = (await searchParams).page;
  const parsed = typeof raw === "string" ? Number(raw) : 1;
  const page = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  await advanceDueForStore(store.id, new Date());
  const [summary, ledger] = await Promise.all([getWalletSummary(store.id), listLedger(store.id, page, PAGE_SIZE)]);
  const totalPages = Math.max(1, Math.ceil(ledger.total / PAGE_SIZE));
  const linkCls = "rounded-control border border-border bg-surface px-3 py-2 text-sm hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-bold">Keuangan</h1>
        {summary.bank && <WithdrawDialog available={summary.available} disabled={summary.available < MIN_WITHDRAWAL} />}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label="Saldo tersedia" value={formatRupiah(summary.available)} mono />
        <StatCard label="Saldo tertahan" value={formatRupiah(summary.held)} mono hint="Cair setelah pesanan selesai" />
      </div>
      <div className="rounded-card border border-border bg-surface p-4 text-sm">
        {summary.bank ? (
          <p>
            <span className="text-ink-2">Rekening penarikan: </span>
            {summary.bank.name} <span className="font-mono tabular-nums">{summary.bank.accountNumberMasked}</span> a.n. {summary.bank.accountName}
          </p>
        ) : (
          <Link href="/seller/pengaturan" className="font-medium text-accent underline">
            Lengkapi rekening bank di Pengaturan Toko
          </Link>
        )}
      </div>
      <section aria-labelledby="riwayat" className="flex flex-col gap-3">
        <h2 id="riwayat" className="font-heading text-lg font-semibold">Riwayat transaksi</h2>
        <LedgerTable rows={ledger.rows} />
        {totalPages > 1 && (
          <nav aria-label="Halaman" className="flex items-center justify-between gap-2 text-sm">
            {page > 1 ? (
              <Link href={`/seller/keuangan?page=${page - 1}`} className={linkCls}>
                Sebelumnya
              </Link>
            ) : (
              <span />
            )}
            <span className="text-ink-2">
              Halaman {page} dari {totalPages}
            </span>
            {page < totalPages ? (
              <Link href={`/seller/keuangan?page=${page + 1}`} className={linkCls}>
                Berikutnya
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
