import type { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { canTransitionPayment } from "@/lib/midtrans/status";

const FAILURE_STATUSES: PaymentStatus[] = ["DENIED", "CANCELLED", "EXPIRED"];

type StatusEntry = { status: OrderStatus; at: string; note?: string };

/**
 * Move a payment (and its orders) to a new status inside the caller's transaction.
 * Returns false, changing nothing, when the transition is not allowed (e.g. duplicates).
 *
 * - Failure (DENIED/CANCELLED/EXPIRED): stock goes back for every item of orders still
 *   PENDING_PAYMENT, and each voucher used by the payment gets usedCount - 1 (floor 0).
 * - SETTLEMENT: payment.paidAt is set; orders become PAID with paidAt.
 * - Every order gets `{status, at, note}` appended to statusHistory; `status` itself only
 *   changes on orders that are still PENDING_PAYMENT.
 */
export async function transitionPayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
  next: { payment: PaymentStatus; order: OrderStatus },
  note: string,
  meta?: { transactionId?: string; paymentType?: string; raw?: unknown; paidAt?: Date },
): Promise<boolean> {
  // Serialize with any other writer of this payment (no-op if the caller already holds it).
  await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    include: { orders: { include: { items: true } } },
  });
  if (!payment || !canTransitionPayment(payment.status, next.payment)) return false;

  const now = new Date();
  const paidAt = next.payment === "SETTLEMENT" ? (meta?.paidAt ?? now) : undefined;
  await tx.payment.update({
    where: { id: paymentId },
    data: {
      status: next.payment,
      ...(paidAt ? { paidAt } : {}),
      ...(meta?.transactionId ? { midtransTransactionId: meta.transactionId } : {}),
      ...(meta?.paymentType ? { paymentType: meta.paymentType } : {}),
      ...(meta?.raw !== undefined ? { rawResponse: meta.raw as Prisma.InputJsonValue } : {}),
    },
  });

  if (FAILURE_STATUSES.includes(next.payment)) {
    // Release reserved stock, in variant-id order (same order checkout locks rows in).
    const qty = new Map<string, number>();
    for (const o of payment.orders) {
      if (o.status !== "PENDING_PAYMENT") continue;
      for (const it of o.items) qty.set(it.variantId, (qty.get(it.variantId) ?? 0) + it.quantity);
    }
    for (const variantId of [...qty.keys()].sort()) {
      await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: qty.get(variantId)! } } });
    }
    // A platform voucher is shared by all orders of the payment but was counted once.
    const voucherIds = new Set<string>();
    for (const o of payment.orders) {
      if (o.storeVoucherId) voucherIds.add(o.storeVoucherId);
      if (o.platformVoucherId) voucherIds.add(o.platformVoucherId);
    }
    for (const id of [...voucherIds].sort()) {
      await tx.$executeRaw`UPDATE vouchers SET used_count = GREATEST(used_count - 1, 0) WHERE id = ${id}::uuid`;
    }
  }

  const at = now.toISOString();
  for (const o of payment.orders) {
    const history = Array.isArray(o.statusHistory) ? (o.statusHistory as StatusEntry[]) : [];
    const entry: StatusEntry = { status: next.order, at, note };
    const advance = o.status === "PENDING_PAYMENT";
    await tx.order.update({
      where: { id: o.id },
      data: {
        statusHistory: [...history, entry] as Prisma.InputJsonValue,
        ...(advance ? { status: next.order } : {}),
        ...(advance && next.order === "PAID" ? { paidAt: paidAt ?? now } : {}),
      },
    });
  }
  return true;
}
