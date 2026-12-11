import type { OrderStatus, PaymentStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

type Status = OrderStatus | PaymentStatus;

const LABELS: Record<string, string> = {
  PENDING_PAYMENT: "Menunggu Pembayaran",
  PAID: "Dibayar",
  PROCESSING: "Diproses",
  SHIPPED: "Dikirim",
  DELIVERED: "Tiba di Tujuan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  EXPIRED: "Kedaluwarsa",
  REFUND_REQUESTED: "Pengajuan Pengembalian",
  REFUNDED: "Dana Dikembalikan",
  PENDING: "Menunggu Pembayaran",
  CHALLENGE: "Menunggu Verifikasi",
  SETTLEMENT: "Berhasil",
  DENIED: "Ditolak",
};

const TONE: Record<string, string> = {
  PAID: "text-success bg-success/10",
  COMPLETED: "text-success bg-success/10",
  SETTLEMENT: "text-success bg-success/10",
  PENDING_PAYMENT: "text-warning bg-warning/10",
  PENDING: "text-warning bg-warning/10",
  CHALLENGE: "text-warning bg-warning/10",
  PROCESSING: "text-warning bg-warning/10",
  CANCELLED: "text-danger bg-danger/10",
  EXPIRED: "text-danger bg-danger/10",
  DENIED: "text-danger bg-danger/10",
};

export const statusLabel = (s: string) => LABELS[s] ?? s;

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold",
        TONE[status] ?? "bg-muted text-ink-2",
        className,
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
