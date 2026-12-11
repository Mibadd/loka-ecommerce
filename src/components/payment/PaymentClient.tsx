"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatRupiah } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/orders/StatusBadge";
import { Countdown } from "./Countdown";
import { SnapPayButton } from "./SnapPayButton";
import { SandboxHelper } from "./SandboxHelper";

export type PaymentViewJson = {
  id: string;
  midtransOrderId: string;
  status: string;
  grossAmount: number;
  expiredAt: string;
  paidAt: string | null;
  snapToken: string | null;
  mode: "sandbox" | "mock";
  orders: { id: string; invoiceNumber: string; storeName: string; status: string; total: number }[];
};

const isPending = (s: string) => s === "PENDING" || s === "CHALLENGE";

export function PaymentClient({ initial, showSandboxHelper }: { initial: PaymentViewJson; showSandboxHelper: boolean }) {
  const [view, setView] = useState(initial);
  const [checking, setChecking] = useState(false);
  const pending = isPending(view.status);

  const refresh = useCallback(async (path = "status", method = "GET") => {
    const res = await fetch(`/api/payments/${initial.id}/${path}`, { method });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      throw new Error(json?.message ?? "Gagal memuat status pembayaran");
    }
    setView((await res.json()) as PaymentViewJson);
  }, [initial.id]);

  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      refresh().catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  async function check() {
    setChecking(true);
    try {
      await refresh("check", "POST");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengecek status");
    } finally {
      setChecking(false);
    }
  }

  const paid = view.status === "SETTLEMENT";
  const failed = !paid && !pending;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <section
        aria-live="polite"
        className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface px-6 py-8 text-center"
      >
        {paid ? (
          <CheckCircle2 className="size-12 text-success" aria-hidden />
        ) : failed ? (
          <XCircle className="size-12 text-danger" aria-hidden />
        ) : (
          <Clock className="size-12 text-warning" aria-hidden />
        )}
        <h1 className="text-xl font-bold">
          {paid ? "Pembayaran Berhasil" : failed ? "Pembayaran Gagal" : "Menunggu Pembayaran"}
        </h1>
        <StatusBadge status={view.status as never} />
        <p className="font-mono text-2xl font-semibold tabular-nums">{formatRupiah(view.grossAmount)}</p>
        {pending && (
          <p className="text-sm text-ink-2">
            <Countdown to={view.expiredAt} prefix="Selesaikan pembayaran dalam " className="font-semibold text-ink" />
          </p>
        )}
        {paid && <p className="text-sm text-ink-2">Terima kasih! Penjual akan segera memproses pesananmu.</p>}
        {failed && (
          <p className="text-sm text-ink-2">
            Pembayaran {view.status === "EXPIRED" ? "kedaluwarsa" : "tidak berhasil"}. Pesanan dibatalkan dan stok dikembalikan.
          </p>
        )}
        <p className="font-mono text-xs text-ink-2">{view.midtransOrderId}</p>
      </section>

      <section aria-label="Daftar pesanan" className="rounded-card border border-border bg-surface">
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Pesanan</h2>
        <ul className="divide-y divide-border">
          {view.orders.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <Link href={`/orders/${o.id}`} className="block truncate font-medium hover:underline">
                  {o.storeName}
                </Link>
                <p className="truncate font-mono text-xs text-ink-2">{o.invoiceNumber}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-mono font-medium tabular-nums">{formatRupiah(o.total)}</span>
                <StatusBadge status={o.status as never} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {pending && (
        <section className="flex flex-col gap-2">
          {view.mode === "sandbox" && view.snapToken ? (
            <SnapPayButton snapToken={view.snapToken} onFinished={() => void check()} />
          ) : (
            <p className="rounded-card border border-border bg-muted p-3 text-sm text-ink-2">
              Mode simulasi aktif: pembayaran tidak memakai Midtrans sungguhan.
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" disabled={checking} onClick={check} className="h-10 shrink-0 sm:flex-1 rounded-control">
              {checking ? "Mengecek..." : "Cek Status Pembayaran"}
            </Button>
            {view.mode === "sandbox" && (
              <a
                href="https://simulator.sandbox.midtrans.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 shrink-0 sm:flex-1 items-center justify-center rounded-control border border-border text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-accent"
              >
                Buka Midtrans Simulator
              </a>
            )}
          </div>
        </section>
      )}

      {paid && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/orders?tab=processing"
            className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            Lihat Pesanan Saya
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control border border-border text-sm font-medium hover:bg-muted"
          >
            Lanjut Belanja
          </Link>
        </div>
      )}
      {failed && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/orders?tab=cancelled"
            className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control border border-border text-sm font-medium hover:bg-muted"
          >
            Lihat Pesanan
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 shrink-0 sm:flex-1 items-center justify-center rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Belanja Lagi
          </Link>
        </div>
      )}

      {showSandboxHelper && pending && <SandboxHelper paymentId={view.id} onDone={() => void refresh()} />}
    </div>
  );
}
