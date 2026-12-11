import { prisma } from "@/lib/prisma";
import { EXPIRY_GRACE_MS, expirePaymentIfOverdue } from "@/lib/payments";

export { EXPIRY_GRACE_MS };
/** Oldest first; anything beyond this waits for the next run. */
export const EXPIRY_BATCH_SIZE = 500;

/**
 * Expire PENDING payments whose expired_at is more than 15 minutes ago: payment and orders
 * become EXPIRED and reserved stock / voucher usage are released. Each payment runs in its
 * own transaction (`expirePaymentIfOverdue`, the same rule a buyer's read applies); one
 * failure does not stop the batch. At most 500 per run, oldest first.
 * Returns how many were expired.
 */
export async function expireOverduePayments(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - EXPIRY_GRACE_MS);
  const due = await prisma.payment.findMany({
    where: { status: "PENDING", expiredAt: { lt: cutoff } },
    select: { id: true },
    orderBy: { expiredAt: "asc" },
    take: EXPIRY_BATCH_SIZE,
  });

  let expired = 0;
  for (const { id } of due) {
    try {
      // Re-checked under the row lock: a webhook may have settled or challenged it meanwhile.
      if (await expirePaymentIfOverdue(id, now)) expired++;
    } catch (e) {
      console.error(`[expire-orders] failed to expire payment ${id}`, e);
    }
  }
  return expired;
}
