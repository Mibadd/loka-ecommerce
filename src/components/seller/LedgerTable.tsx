import type { WalletTransactionType } from "@prisma/client";
import type { LedgerRow } from "@/lib/wallet";
import { formatRupiah } from "@/lib/money";
import { formatWib } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export const LEDGER_TYPE_LABELS: Record<WalletTransactionType, string> = {
  ESCROW_RELEASE: "Dana pesanan",
  PLATFORM_FEE: "Biaya layanan 3%",
  WITHDRAWAL: "Tarik dana",
  REFUND_DEDUCTION: "Potongan refund",
};

export function LedgerTable({ rows }: { rows: LedgerRow[] }) {
  if (rows.length === 0) {
    return <p className="rounded-card border border-border bg-surface p-8 text-center text-sm text-ink-2">Belum ada transaksi.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-border text-xs text-ink-2">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Tanggal (WIB)</th>
            <th scope="col" className="px-4 py-3 font-medium">Jenis</th>
            <th scope="col" className="px-4 py-3 font-medium">Keterangan</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Nominal</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Saldo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border last:border-0">
              <td className="whitespace-nowrap px-4 py-3">{formatWib(r.createdAt)}</td>
              <td className="px-4 py-3">{LEDGER_TYPE_LABELS[r.type]}</td>
              <td className="px-4 py-3 text-ink-2">{r.note ?? r.invoiceNumber ?? "–"}</td>
              <td className={cn("whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums", r.amount >= 0 ? "text-success" : "text-danger")}>
                {r.amount >= 0 ? "+" : "−"}
                {formatRupiah(Math.abs(r.amount))}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums">{formatRupiah(r.balanceAfter)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
