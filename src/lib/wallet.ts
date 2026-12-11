import type { Prisma, WalletTransactionType } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const MIN_WITHDRAWAL = 50_000;

const HELD_STATUSES = ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] as const;

export function sellerNet(o: { subtotalAmount: number; storeDiscount: number; platformFee: number }): {
  gross: number;
  fee: number;
  net: number;
} {
  const gross = Math.max(0, o.subtotalAmount - o.storeDiscount);
  const fee = Math.min(o.platformFee, gross);
  return { gross, fee, net: gross - fee };
}

export type LedgerRow = {
  id: string;
  type: WalletTransactionType;
  amount: number;
  balanceAfter: number;
  note: string | null;
  invoiceNumber: string | null;
  createdAt: string;
};

async function lockStore(tx: Prisma.TransactionClient, storeId: string): Promise<bigint> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM stores WHERE id = ${storeId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw new AppError("NOT_FOUND", "Toko tidak ditemukan", 404);
  // Read after the lock so the balance is never stale.
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { walletBalance: true } });
  return store.walletBalance;
}

/**
 * Runs inside the caller's transaction. Callers that hold an order row lock
 * must call this afterwards, so lock order is always order then store.
 */
export async function releaseEscrow(tx: Prisma.TransactionClient, orderId: string, now: Date): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { storeId: true, invoiceNumber: true, subtotalAmount: true, storeDiscount: true, platformFee: true },
  });
  if (!order) throw new AppError("NOT_FOUND", "Pesanan tidak ditemukan", 404);

  let balance = await lockStore(tx, order.storeId);

  const existing = await tx.walletTransaction.findUnique({
    where: { orderId_type: { orderId, type: "ESCROW_RELEASE" } },
    select: { id: true },
  });
  if (existing) return false;

  const { gross, fee, net } = sellerNet(order);

  balance += BigInt(gross);
  await tx.walletTransaction.create({
    data: {
      storeId: order.storeId,
      orderId,
      type: "ESCROW_RELEASE",
      amount: BigInt(gross),
      balanceAfter: balance,
      status: "SUCCESS",
      note: `Pesanan ${order.invoiceNumber}`,
      createdAt: now,
    },
  });
  if (fee > 0) {
    balance -= BigInt(fee);
    await tx.walletTransaction.create({
      data: {
        storeId: order.storeId,
        orderId,
        type: "PLATFORM_FEE",
        amount: BigInt(-fee),
        balanceAfter: balance,
        status: "SUCCESS",
        note: `Biaya platform ${order.invoiceNumber}`,
        // one millisecond later so the fee sorts as the newer row
        createdAt: new Date(now.getTime() + 1),
      },
    });
  }
  await tx.store.update({ where: { id: order.storeId }, data: { walletBalance: { increment: BigInt(net) } } });
  return true;
}

function maskAccount(n: string): string {
  return `••••${n.slice(-4)}`;
}

export async function getWalletSummary(storeId: string): Promise<{
  available: number;
  held: number;
  bank: { name: string; accountNumberMasked: string; accountName: string } | null;
}> {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: { walletBalance: true, bankName: true, bankAccountNumber: true, bankAccountName: true },
  });
  if (!store) throw new AppError("NOT_FOUND", "Toko tidak ditemukan", 404);
  const orders = await prisma.order.findMany({
    where: { storeId, status: { in: [...HELD_STATUSES] } },
    select: { subtotalAmount: true, storeDiscount: true, platformFee: true },
  });
  const held = orders.reduce((sum, o) => sum + sellerNet(o).net, 0);
  const bank =
    store.bankName && store.bankAccountNumber && store.bankAccountName
      ? {
          name: store.bankName,
          accountNumberMasked: maskAccount(store.bankAccountNumber),
          accountName: store.bankAccountName,
        }
      : null;
  return { available: Number(store.walletBalance), held, bank };
}

type TxRow = {
  id: string;
  type: WalletTransactionType;
  amount: bigint;
  balanceAfter: bigint;
  note: string | null;
  createdAt: Date;
  order: { invoiceNumber: string } | null;
};

function toRow(r: TxRow): LedgerRow {
  return {
    id: r.id,
    type: r.type,
    amount: Number(r.amount),
    balanceAfter: Number(r.balanceAfter),
    note: r.note,
    invoiceNumber: r.order?.invoiceNumber ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listLedger(
  storeId: string,
  page: number,
  pageSize = 20,
): Promise<{ rows: LedgerRow[]; total: number }> {
  const p = Number.isInteger(page) && page >= 1 ? page : 1;
  const [rows, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where: { storeId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (p - 1) * pageSize,
      take: pageSize,
      include: { order: { select: { invoiceNumber: true } } },
    }),
    prisma.walletTransaction.count({ where: { storeId } }),
  ]);
  return { rows: rows.map(toRow), total };
}

export async function withdraw(storeId: string, amount: number, now: Date = new Date()): Promise<LedgerRow> {
  if (!Number.isInteger(amount) || amount < MIN_WITHDRAWAL) {
    throw new AppError("WITHDRAW_MIN", "Minimal penarikan Rp50.000", 400);
  }
  return prisma.$transaction(async (tx) => {
    const balance = await lockStore(tx, storeId);
    const store = await tx.store.findUniqueOrThrow({
      where: { id: storeId },
      select: { bankName: true, bankAccountNumber: true, bankAccountName: true },
    });
    if (!store.bankName || !store.bankAccountNumber || !store.bankAccountName) {
      throw new AppError("BANK_NOT_SET", "Lengkapi rekening bank di Pengaturan Toko", 400);
    }
    if (BigInt(amount) > balance) throw new AppError("INSUFFICIENT_BALANCE", "Saldo tidak cukup", 400);
    const after = balance - BigInt(amount);
    await tx.store.update({ where: { id: storeId }, data: { walletBalance: { decrement: BigInt(amount) } } });
    const row = await tx.walletTransaction.create({
      data: {
        storeId,
        type: "WITHDRAWAL",
        amount: BigInt(-amount),
        balanceAfter: after,
        status: "SUCCESS",
        note: `Tarik dana ke ${store.bankName} ${maskAccount(store.bankAccountNumber)} (simulasi)`,
        createdAt: now,
      },
      include: { order: { select: { invoiceNumber: true } } },
    });
    return toRow(row);
  });
}
