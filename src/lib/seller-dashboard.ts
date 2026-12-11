import { prisma } from "@/lib/prisma";
import { SELLER_RESPONSE_MS } from "@/lib/fulfillment";
import { advanceDueForStore, toSellerOrderSummary, type SellerOrderSummary } from "@/lib/seller-orders";
import { getWalletSummary } from "@/lib/wallet";

const WIB_OFFSET_MS = 7 * 3600_000;
export const LOW_STOCK_THRESHOLD = 5;

/** UTC instants of this month's start and next month's start in Asia/Jakarta (UTC+7, no DST). */
export function jakartaMonthRange(now: Date): { start: Date; end: Date } {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = wib.getUTCMonth();
  return {
    start: new Date(Date.UTC(y, m, 1) - WIB_OFFSET_MS),
    end: new Date(Date.UTC(y, m + 1, 1) - WIB_OFFSET_MS),
  };
}

export type LowStockItem = { productId: string; name: string; variantLabel: string; stock: number };

export type SellerDashboard = {
  toProcess: { count: number; nearestRespondBy: string | null };
  readyToShip: number;
  available: number;
  held: number;
  ordersThisMonth: number;
  netThisMonth: number;
  actionOrders: SellerOrderSummary[];
  lowStock: LowStockItem[];
};

export async function getSellerDashboard(storeId: string, now: Date = new Date()): Promise<SellerDashboard> {
  await advanceDueForStore(storeId, now);
  const { start, end } = jakartaMonthRange(now);
  const [paidCount, paidRows, readyToShip, wallet, ordersThisMonth, net, actionRows, lowRows] = await Promise.all([
    prisma.order.count({ where: { storeId, status: "PAID" } }),
    prisma.order.findMany({ where: { storeId, status: "PAID" }, select: { paidAt: true, respondBy: true } }),
    prisma.order.count({ where: { storeId, status: "PROCESSING" } }),
    getWalletSummary(storeId),
    prisma.order.count({ where: { storeId, paidAt: { gte: start, lt: end } } }),
    prisma.walletTransaction.aggregate({
      where: { storeId, type: { in: ["ESCROW_RELEASE", "PLATFORM_FEE"] }, createdAt: { gte: start, lt: end } },
      _sum: { amount: true },
    }),
    prisma.order.findMany({
      where: { storeId, status: { in: ["PAID", "PROCESSING"] } },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
      take: 5,
      include: { items: true },
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, stock: { lte: LOW_STOCK_THRESHOLD }, product: { storeId, status: "ACTIVE" } },
      orderBy: [{ stock: "asc" }, { id: "asc" }],
      take: 5,
      select: { stock: true, color: true, size: true, product: { select: { id: true, name: true } } },
    }),
  ]);
  const deadlines = paidRows
    .map((o) => o.respondBy ?? (o.paidAt ? new Date(o.paidAt.getTime() + SELLER_RESPONSE_MS) : null))
    .filter((d): d is Date => d !== null);
  const deadline = deadlines.length ? new Date(Math.min(...deadlines.map((d) => d.getTime()))) : null;
  return {
    toProcess: { count: paidCount, nearestRespondBy: deadline?.toISOString() ?? null },
    readyToShip,
    available: wallet.available,
    held: wallet.held,
    ordersThisMonth,
    netThisMonth: Number(net._sum.amount ?? BigInt(0)),
    actionOrders: actionRows.map(toSellerOrderSummary),
    lowStock: lowRows.map((v) => ({
      productId: v.product.id,
      name: v.product.name,
      variantLabel: [v.color, v.size].filter(Boolean).join(" / ") || "–",
      stock: v.stock,
    })),
  };
}

