import { prisma } from "@/lib/prisma";
import { transitionPayment } from "@/lib/payments";

/** Webhooks may still be in flight right after expired_at; give Midtrans this long first. */
export const EXPIRY_GRACE_MS = 15 * 60 * 1000;
/** Oldest first; anything beyond this waits for the next run. */
export const EXPIRY_BATCH_SIZE = 500;

/**
 * Expire PENDING payments whose expired_at is more than 15 minutes ago: payment and orders
 * become EXPIRED and reserved stock / voucher usage are released. Each payment runs in its
 * own transaction; one failure does not stop the batch. At most 500 per run, oldest first.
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
      const done = await prisma.$transaction(
        async (tx) => {
          // Re-check under the row lock: a webhook may have settled or challenged it meanwhile.
          const [row] = await tx.$queryRaw<{ status: string }[]>`
            SELECT status::text AS status FROM payments WHERE id = ${id}::uuid FOR UPDATE`;
          if (row?.status !== "PENDING") return false;
          return transitionPayment(
            tx,
            id,
            { payment: "EXPIRED", order: "EXPIRED" },
            "Batas waktu pembayaran habis",
            undefined,
            now,
          );
        },
        { timeout: 15000 },
      );
      if (done) expired++;
    } catch (e) {
      console.error(`[expire-orders] failed to expire payment ${id}`, e);
    }
  }
  return expired;
}
