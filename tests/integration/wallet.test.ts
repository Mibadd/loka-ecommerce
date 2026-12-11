import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { getWalletSummary, listLedger, releaseEscrow, withdraw } from "@/lib/wallet";

let seq = 0;
async function makeOrder(
  storeId: string,
  status: "PAID" | "COMPLETED" | "CANCELLED" = "COMPLETED",
  o: { subtotalAmount?: number; storeDiscount?: number; platformFee?: number } = {},
) {
  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
  seq += 1;
  return prisma.order.create({
    data: {
      invoiceNumber: `INV-WALLET-${seq}`,
      buyerId: buyer.id,
      storeId,
      status,
      shippingAddressSnapshot: {},
      courierCode: "jne",
      serviceLevel: "REG",
      serviceName: "JNE Reguler",
      subtotalAmount: o.subtotalAmount ?? 189000,
      storeDiscount: o.storeDiscount ?? 0,
      shippingCost: 10000,
      platformFee: o.platformFee ?? 5670,
      totalAmount: 199000,
      expiredAt: new Date(),
    },
  });
}

async function setBalance(storeId: string, n: number) {
  await prisma.store.update({ where: { id: storeId }, data: { walletBalance: BigInt(n) } });
}

/** Holds the store row lock while the competitors start, so they provably queue behind it. */
async function overlap<T>(storeId: string, start: () => Promise<T>[]): Promise<PromiseSettledResult<T>[]> {
  let running: Promise<T>[] = [];
  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM stores WHERE id = ${storeId}::uuid FOR UPDATE`;
      running = start();
      await new Promise((r) => setTimeout(r, 200));
    },
    { timeout: 10000 },
  );
  return Promise.allSettled(running);
}

describe("wallet", () => {
  let storeId: string;
  beforeEach(async () => {
    await resetDb();
    storeId = (await prisma.store.findUniqueOrThrow({ where: { code: "LKE" } })).id;
  });

  it("releaseEscrow is idempotent", async () => {
    const order = await makeOrder(storeId);
    const now = new Date();
    expect(await prisma.$transaction((tx) => releaseEscrow(tx, order.id, now))).toBe(true);
    expect(await prisma.$transaction((tx) => releaseEscrow(tx, order.id, now))).toBe(false);
    const rows = await prisma.walletTransaction.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });
    expect(rows).toHaveLength(2);
    const release = rows.find((r) => r.type === "ESCROW_RELEASE")!;
    const fee = rows.find((r) => r.type === "PLATFORM_FEE")!;
    expect(release.amount).toBe(BigInt(189000));
    expect(release.note).toBe(`Pesanan ${order.invoiceNumber}`);
    expect(fee.amount).toBe(BigInt(-5670));
    expect(fee.balanceAfter).toBe(BigInt(183330));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: storeId } })).walletBalance).toBe(BigInt(183330));
  });

  it("concurrent releases of the same order release exactly once", async () => {
    const order = await makeOrder(storeId);
    const now = new Date();
    const r = await overlap(storeId, () => [
      prisma.$transaction((tx) => releaseEscrow(tx, order.id, now)),
      prisma.$transaction((tx) => releaseEscrow(tx, order.id, now)),
    ]);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    const values = r.map((x) => (x as PromiseFulfilledResult<boolean>).value);
    expect(values.filter(Boolean)).toHaveLength(1);
    const rows = await prisma.walletTransaction.findMany({ where: { storeId } });
    expect(rows.map((x) => x.type).sort()).toEqual(["ESCROW_RELEASE", "PLATFORM_FEE"]);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: storeId } })).walletBalance).toBe(BigInt(183330));
  });

  it("no fee row when fee is zero", async () => {
    const order = await makeOrder(storeId, "COMPLETED", { platformFee: 0 });
    await prisma.$transaction((tx) => releaseEscrow(tx, order.id, new Date()));
    expect(await prisma.walletTransaction.count({ where: { storeId } })).toBe(1);
  });

  it("held includes PAID and excludes COMPLETED and CANCELLED", async () => {
    await makeOrder(storeId, "PAID");
    await makeOrder(storeId, "COMPLETED");
    await makeOrder(storeId, "CANCELLED");
    const s = await getWalletSummary(storeId);
    expect(s.held).toBe(183330);
    expect(s.available).toBe(0);
    expect(s.bank?.name).toBe("BCA");
    expect(s.bank?.accountNumberMasked).toMatch(/^••••\d{4}$/);
  });

  it("listLedger returns newest first with invoice number", async () => {
    const order = await makeOrder(storeId);
    await prisma.$transaction((tx) => releaseEscrow(tx, order.id, new Date()));
    const { rows, total } = await listLedger(storeId, 1);
    expect(total).toBe(2);
    expect(rows[0].createdAt >= rows[1].createdAt).toBe(true);
    expect(rows[0].invoiceNumber).toBe(order.invoiceNumber);
    expect(typeof rows[0].amount).toBe("number");
  });

  it("withdraw validates", async () => {
    await setBalance(storeId, 100_000);
    await expect(withdraw(storeId, 49_999)).rejects.toMatchObject({ code: "WITHDRAW_MIN" });
    await expect(withdraw(storeId, 100_001)).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    await prisma.store.update({
      where: { id: storeId },
      data: { bankName: null, bankAccountNumber: null, bankAccountName: null },
    });
    await expect(withdraw(storeId, 50_000)).rejects.toMatchObject({ code: "BANK_NOT_SET" });
  });

  it("withdraw writes a ledger row and reduces balance", async () => {
    await setBalance(storeId, 100_000);
    const row = await withdraw(storeId, 60_000);
    expect(row.amount).toBe(-60_000);
    expect(row.balanceAfter).toBe(40_000);
    expect(row.note).toMatch(/^Tarik dana ke BCA ••••\d{4} \(simulasi\)$/);
  });

  it("parallel withdrawals: exactly one succeeds", async () => {
    await setBalance(storeId, 100_000);
    const r = await overlap(storeId, () => [withdraw(storeId, 60_000), withdraw(storeId, 60_000)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const rej = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(rej.reason).toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    const s = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(s.walletBalance).toBe(BigInt(40_000));
  });

  it("release and withdrawal in parallel keep balance consistent", async () => {
    await setBalance(storeId, 100_000);
    const order = await makeOrder(storeId);
    const r = await overlap<unknown>(storeId, () => [
      prisma.$transaction((tx) => releaseEscrow(tx, order.id, new Date())),
      withdraw(storeId, 60_000),
    ]);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    const s = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    const agg = await prisma.walletTransaction.aggregate({ where: { storeId }, _sum: { amount: true } });
    expect(s.walletBalance).toBe(BigInt(100_000) + (agg._sum.amount ?? BigInt(0)));
    expect(s.walletBalance).toBe(BigInt(100_000 + 183330 - 60_000));
    const last = await prisma.walletTransaction.findFirstOrThrow({ where: { storeId }, orderBy: { createdAt: "desc" } });
    expect(last.balanceAfter).toBeGreaterThanOrEqual(BigInt(0));
  });
});
