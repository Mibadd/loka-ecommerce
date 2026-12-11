import { z } from "zod";
import type { OrderStatus, PaymentStatus, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { canTransitionPayment, mapMidtransStatus } from "@/lib/midtrans/status";
import { verifySignature } from "@/lib/midtrans/signature";
import {
  buildSignedNotification,
  getMidtransMode,
  getServerKey,
  getTransactionStatus,
  isMockPaymentsDisabled,
} from "@/lib/midtrans/client";
import type { MidtransNotification } from "@/lib/midtrans/types";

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
 * `now` stamps statusHistory and the default paidAt.
 */
export async function transitionPayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
  next: { payment: PaymentStatus; order: OrderStatus },
  note: string,
  meta?: { transactionId?: string; paymentType?: string; raw?: unknown; paidAt?: Date },
  now: Date = new Date(),
): Promise<boolean> {
  // Serialize with any other writer of this payment (no-op if the caller already holds it).
  await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
  // Then the payment's orders (lock order payment -> orders; fulfillment never takes the payment lock),
  // so the statusHistory/status read below cannot miss a concurrent fulfillment write.
  await tx.$queryRaw`SELECT id FROM orders WHERE payment_id = ${paymentId}::uuid ORDER BY id FOR UPDATE`;
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    include: { orders: { include: { items: true } } },
  });
  if (!payment || !canTransitionPayment(payment.status, next.payment)) return false;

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

/** Webhooks may still be in flight right after expired_at; give Midtrans this long first. */
export const EXPIRY_GRACE_MS = 15 * 60 * 1000;

/**
 * Expire one payment if it is still PENDING and its expired_at is more than 15 minutes
 * before `now`: payment and orders become EXPIRED and stock / voucher usage are released.
 * Checked under the payment row lock, so the cron, a buyer's read and a webhook never
 * release twice. Returns whether it expired the payment.
 */
export async function expirePaymentIfOverdue(paymentId: string, now: Date = new Date()): Promise<boolean> {
  return prisma.$transaction(
    async (tx) => {
      const [row] = await tx.$queryRaw<{ status: string; expiredAt: Date }[]>`
        SELECT status::text AS status, expired_at AS "expiredAt" FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
      if (row?.status !== "PENDING" || row.expiredAt.getTime() >= now.getTime() - EXPIRY_GRACE_MS) return false;
      return transitionPayment(
        tx,
        paymentId,
        { payment: "EXPIRED", order: "EXPIRED" },
        "Batas waktu pembayaran habis",
        undefined,
        now,
      );
    },
    { timeout: 15000 },
  );
}

export type NotificationResult = {
  httpStatus: 200 | 400 | 403 | 404 | 503;
  result:
    | "processed"
    | "ignored"
    | "invalid_signature"
    | "amount_mismatch"
    | "not_found"
    | "late_settlement"
    | "mock_disabled";
};

// statusHistory notes per incoming payment status.
const NOTES: Record<PaymentStatus, string> = {
  PENDING: "Menunggu pembayaran",
  CHALLENGE: "Pembayaran sedang ditinjau",
  SETTLEMENT: "Pembayaran berhasil",
  DENIED: "Pembayaran ditolak",
  CANCELLED: "Pembayaran dibatalkan",
  EXPIRED: "Batas waktu pembayaran habis",
  REFUNDED: "Dana dikembalikan",
};

const FAILURE_FINAL: PaymentStatus[] = ["DENIED", "CANCELLED", "EXPIRED"];
const MAX_LOGGED_PAYLOAD = 1024;

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Postgres text/jsonb rejects NUL and unpaired surrogates: drop NUL, replace lone surrogates. */
const cleanText = (t: string): string => t.replaceAll("\u0000", "").replace(LONE_SURROGATE, "\uFFFD");

function sanitizeJson(v: unknown): unknown {
  if (typeof v === "string") return cleanText(v);
  if (Array.isArray(v)) return v.map(sanitizeJson);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, val]) => [cleanText(k), sanitizeJson(val)]));
  }
  return v;
}

/** Untrusted payloads are stored only up to 1 KB: larger ones become `{ truncated, preview }`. */
function boundedPayload(v: unknown): Prisma.InputJsonValue {
  try {
    const clean = sanitizeJson(v ?? null);
    const json = JSON.stringify(clean) ?? "null";
    if (json.length > MAX_LOGGED_PAYLOAD) {
      return { truncated: true, preview: cleanText(json.slice(0, MAX_LOGGED_PAYLOAD)) };
    }
    return clean as Prisma.InputJsonValue;
  } catch {
    // e.g. absurdly deep nesting overflowing the stack
    return { truncated: true, preview: "" };
  }
}

const str = (v: unknown, max = Infinity): string =>
  cleanText((typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max));

async function writeWebhookLog(
  db: PrismaClient | Prisma.TransactionClient,
  n: MidtransNotification,
  signatureValid: boolean,
  httpStatus: number,
  note: string | null,
): Promise<void> {
  await db.webhookLog.create({
    data: {
      midtransOrderId: str(n.order_id, 100),
      transactionStatus: str(n.transaction_status, 50),
      signatureValid,
      httpStatus,
      note,
      // Only signed (genuine) notifications are kept whole.
      payloadJson: signatureValid ? (sanitizeJson(n) as Prisma.InputJsonValue) : boundedPayload(n),
    },
  });
}

/** Webhook body that is not a JSON object: one bounded log row, nothing else. */
export async function logInvalidWebhookPayload(body: unknown): Promise<void> {
  await prisma.webhookLog.create({
    data: {
      midtransOrderId: "",
      transactionStatus: "",
      signatureValid: false,
      httpStatus: 400,
      note: "INVALID_PAYLOAD",
      payloadJson: boundedPayload(body),
    },
  });
}

/**
 * Apply one Midtrans notification (webhook, Status API body or the dev simulator).
 * Order: mock-in-production guard -> signature -> payment lookup -> gross amount -> status
 * mapping -> locked transition.
 * Writes exactly one webhook_logs row per call; where state changes, in the same transaction.
 */
export async function applyPaymentNotification(n: MidtransNotification): Promise<NotificationResult> {
  if (isMockPaymentsDisabled()) {
    await writeWebhookLog(prisma, n, false, 503, "MOCK_DISABLED");
    return { httpStatus: 503, result: "mock_disabled" };
  }
  if (!verifySignature(n, getServerKey())) {
    await writeWebhookLog(prisma, n, false, 403, "INVALID_SIGNATURE");
    return { httpStatus: 403, result: "invalid_signature" };
  }

  const payment = await prisma.payment.findUnique({
    where: { midtransOrderId: str(n.order_id) },
    select: { id: true, grossAmount: true },
  });
  if (!payment) {
    await writeWebhookLog(prisma, n, true, 404, "NOT_FOUND");
    return { httpStatus: 404, result: "not_found" };
  }

  // Midtrans sends "396000.00"; amounts are whole Rupiah.
  if (Number(n.gross_amount) !== Number(payment.grossAmount)) {
    await writeWebhookLog(prisma, n, true, 400, "AMOUNT_MISMATCH");
    return { httpStatus: 400, result: "amount_mismatch" };
  }

  const next = mapMidtransStatus(str(n.transaction_status), typeof n.fraud_status === "string" ? n.fraud_status : undefined);
  if (!next) {
    await writeWebhookLog(prisma, n, true, 200, "UNKNOWN_STATUS");
    return { httpStatus: 200, result: "ignored" };
  }

  try {
    return await prisma.$transaction(
      async (tx): Promise<NotificationResult> => {
        const [row] = await tx.$queryRaw<{ status: PaymentStatus }[]>`
          SELECT status::text AS status FROM payments WHERE id = ${payment.id}::uuid FOR UPDATE`;
        if (FAILURE_FINAL.includes(row.status) && next.payment === "SETTLEMENT") {
          // Money arrived after the reservation was released: never revive the orders.
          await writeWebhookLog(tx, n, true, 200, "LATE_SETTLEMENT");
          return { httpStatus: 200, result: "late_settlement" };
        }
        const applied = await transitionPayment(tx, payment.id, next, NOTES[next.payment], {
          transactionId: typeof n.transaction_id === "string" ? n.transaction_id : undefined,
          paymentType: typeof n.payment_type === "string" ? n.payment_type : undefined,
          raw: sanitizeJson(n),
        });
        const note = applied ? null : row.status === next.payment ? "DUPLICATE" : "IGNORED";
        await writeWebhookLog(tx, n, true, 200, note);
        return { httpStatus: 200, result: applied ? "processed" : "ignored" };
      },
      { timeout: 15000 },
    );
  } catch (e) {
    // The transaction rolled back its log row; keep a trace of the attempt, then let it surface (500 -> Midtrans retries).
    await writeWebhookLog(prisma, n, true, 500, `ERROR: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500)).catch(
      () => undefined,
    );
    throw e;
  }
}

export type PaymentView = {
  id: string;
  midtransOrderId: string;
  status: PaymentStatus;
  grossAmount: number;
  expiredAt: Date;
  paidAt: Date | null;
  snapToken: string | null;
  mode: "sandbox" | "mock";
  orders: { id: string; invoiceNumber: string; storeName: string; status: OrderStatus; total: number }[];
};

const notFound = () => new AppError("NOT_FOUND", "Pembayaran tidak ditemukan", 404);

const loadOwnPayment = (userId: string, paymentId: string) =>
  prisma.payment.findFirst({
    where: { id: paymentId, buyerId: userId },
    include: { orders: { orderBy: { invoiceNumber: "asc" }, include: { store: { select: { name: true } } } } },
  });
type OwnPayment = NonNullable<Awaited<ReturnType<typeof loadOwnPayment>>>;

/** Owner-only load, no side effects. NOT_FOUND for malformed ids and other buyers' payments. */
async function loadOwnOrThrow(userId: string, paymentId: string): Promise<OwnPayment> {
  if (!z.uuid().safeParse(paymentId).success) throw notFound();
  const p = await loadOwnPayment(userId, paymentId);
  if (!p) throw notFound();
  return p;
}

const isOverdue = (p: OwnPayment, now: Date) =>
  p.status === "PENDING" && p.expiredAt.getTime() < now.getTime() - EXPIRY_GRACE_MS;

function toView(p: OwnPayment): PaymentView {
  return {
    id: p.id,
    midtransOrderId: p.midtransOrderId,
    status: p.status,
    grossAmount: Number(p.grossAmount),
    expiredAt: p.expiredAt,
    paidAt: p.paidAt,
    snapToken: p.snapToken,
    mode: getMidtransMode(),
    orders: p.orders.map((o) => ({
      id: o.id,
      invoiceNumber: o.invoiceNumber,
      storeName: o.store.name,
      status: o.status,
      total: o.totalAmount,
    })),
  };
}

/** Sandbox: pull the Status API and apply it like a (signature-verified) webhook. Throws PAYMENT_GATEWAY. */
async function syncFromGateway(midtransOrderId: string): Promise<void> {
  let body: MidtransNotification | null;
  try {
    body = await getTransactionStatus(midtransOrderId);
  } catch (e) {
    console.error(`[payments] Status API failed for ${midtransOrderId}`, e);
    throw new AppError("PAYMENT_GATEWAY", "Gagal mengecek status pembayaran. Silakan coba lagi.", 502);
  }
  // null = Midtrans has no such transaction (the buyer never paid): nothing to apply.
  if (body) await applyPaymentNotification(body);
}

/** Expire a still-overdue payment and reload it; failures are logged and left to the cron. */
async function expireIfStillOverdue(userId: string, p: OwnPayment, now: Date): Promise<OwnPayment> {
  if (!isOverdue(p, now)) return p;
  try {
    if (await expirePaymentIfOverdue(p.id, now)) return loadOwnOrThrow(userId, p.id);
  } catch (e) {
    console.error(`[payments] expire-on-read failed for ${p.id}`, e);
  }
  return p;
}

/**
 * The buyer's own payment, or NOT_FOUND (also for malformed ids and other buyers' payments).
 * A PENDING payment already past the cron's grace window is expired here, so the buyer never
 * sees a dead payment as payable while waiting for the next cron run. In sandbox mode the
 * gateway is asked first (a missed webhook may hold a settlement); if it cannot be reached
 * the payment is left PENDING for the cron rather than expired blind.
 */
export async function getPaymentForUser(userId: string, paymentId: string, now: Date = new Date()): Promise<PaymentView> {
  let p = await loadOwnOrThrow(userId, paymentId);
  if (!isOverdue(p, now)) return toView(p);
  if (getMidtransMode() === "sandbox") {
    try {
      await syncFromGateway(p.midtransOrderId);
    } catch (e) {
      if (!(e instanceof AppError)) console.error(`[payments] gateway sync on read failed for ${p.id}`, e);
      return toView(await loadOwnOrThrow(userId, paymentId));
    }
    p = await loadOwnOrThrow(userId, paymentId);
  }
  return toView(await expireIfStillOverdue(userId, p, now));
}

/**
 * "Cek Status Pembayaran": ask Midtrans for the latest status (sandbox only) and apply it like
 * a webhook, so the body's signature is verified too; only then expire a payment that is still
 * PENDING past the grace window. Mock mode has no gateway: same as a plain read.
 */
export async function refreshPaymentFromGateway(userId: string, paymentId: string, now: Date = new Date()): Promise<PaymentView> {
  if (getMidtransMode() !== "sandbox") return getPaymentForUser(userId, paymentId, now);
  const p = await loadOwnOrThrow(userId, paymentId);
  await syncFromGateway(p.midtransOrderId);
  return toView(await expireIfStillOverdue(userId, await loadOwnOrThrow(userId, paymentId), now));
}

export type SimulatedOutcome = "settlement" | "expire";

/** Dev helper: sign a notification for the buyer's own payment and run it through the webhook path. */
export async function simulatePayment(
  userId: string,
  paymentId: string,
  outcome: SimulatedOutcome,
): Promise<{ result: NotificationResult["result"]; payment: PaymentView }> {
  const view = await getPaymentForUser(userId, paymentId);
  const n = buildSignedNotification({
    orderId: view.midtransOrderId,
    grossAmount: view.grossAmount,
    transactionStatus: outcome,
  });
  const { result } = await applyPaymentNotification(n);
  return { result, payment: await getPaymentForUser(userId, paymentId) };
}
