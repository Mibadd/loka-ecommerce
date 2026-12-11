import { z } from "zod";
import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/lib/demo";
import { COURIER_NAMES } from "@/lib/couriers";
import { advanceOrders, dueOrderWhere, SELLER_RESPONSE_MS } from "@/lib/fulfillment";
import { visibleEvents, type TrackingEvent } from "@/lib/tracking";
import { sellerNet } from "@/lib/wallet";
import type { OrderAddress } from "@/lib/orders";

export type SellerOrderTab = "new" | "ready" | "shipped" | "completed" | "cancelled";

export const SELLER_ORDER_TABS: { value: SellerOrderTab; label: string }[] = [
  { value: "new", label: "Perlu Diproses" },
  { value: "ready", label: "Siap Dikirim" },
  { value: "shipped", label: "Dikirim" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Dibatalkan" },
];

const TAB_STATUSES: Record<SellerOrderTab, OrderStatus[]> = {
  new: ["PAID"],
  ready: ["PROCESSING"],
  shipped: ["SHIPPED", "DELIVERED"],
  completed: ["COMPLETED"],
  cancelled: ["CANCELLED"],
};

/** Anything that is not a known tab (including arrays from repeated params) falls back to "new". */
export function parseSellerOrderTab(v: string | string[] | undefined): SellerOrderTab {
  return typeof v === "string" && Object.hasOwn(TAB_STATUSES, v) ? (v as SellerOrderTab) : "new";
}

/** Orders that never reached the seller (unpaid, expired checkout) are not listed. */
function tabWhere(storeId: string, tab: SellerOrderTab): Prisma.OrderWhereInput {
  return {
    storeId,
    status: { in: TAB_STATUSES[tab] },
    ...(tab === "cancelled" ? { paidAt: { not: null } } : {}),
  };
}

export type SellerOrderSummary = {
  id: string;
  invoiceNumber: string;
  status: OrderStatus;
  createdAt: string;
  recipientName: string;
  courierName: string;
  serviceName: string;
  itemCount: number;
  firstItem: { name: string; variantLabel: string; imageUrl: string | null; quantity: number } | null;
  net: number;
  respondBy: string | null;
};

export type SellerOrderDetail = {
  id: string;
  invoiceNumber: string;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  buyerName: string;
  items: { id: string; name: string; variantLabel: string; imageUrl: string | null; unitPrice: number; quantity: number; subtotal: number }[];
  address: OrderAddress;
  courierCode: string;
  courierName: string;
  serviceName: string;
  note: string | null;
  money: { subtotal: number; storeDiscount: number; platformFee: number; net: number };
  respondBy: string | null;
  cancelReason: string | null;
  tracking: { trackingNumber: string; courierName: string; events: TrackingEvent[] } | null;
  history: { status: OrderStatus; at: string; note?: string }[];
  canAccept: boolean;
  canShip: boolean;
  demo: boolean;
  store: { name: string; city: string };
};

const notFound = () => new AppError("NOT_FOUND", "Pesanan tidak ditemukan", 404);

/** Time rules are applied on read. A failure is logged, never thrown. */
export async function advanceDueForStore(storeId: string, now: Date, orderId?: string): Promise<void> {
  try {
    const due = await prisma.order.findMany({
      where: { storeId, ...(orderId ? { id: orderId } : {}), ...dueOrderWhere(now) },
      select: { id: true },
      take: 100,
    });
    await advanceOrders(due.map((o) => o.id), now);
  } catch (e) {
    console.error("[seller-orders] advance-on-read failed", e);
  }
}

/** The response deadline of a PAID order; falls back to paidAt + 48h when respondBy is unset. */
function deadlineOf(o: { status: OrderStatus; respondBy: Date | null; paidAt: Date | null }): Date | null {
  if (o.status !== "PAID") return null;
  return o.respondBy ?? (o.paidAt ? new Date(o.paidAt.getTime() + SELLER_RESPONSE_MS) : null);
}

type OrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;

export function toSellerOrderSummary(o: OrderWithItems): SellerOrderSummary {
  const first = [...o.items].sort((a, b) => a.id.localeCompare(b.id))[0];
  return {
    id: o.id,
    invoiceNumber: o.invoiceNumber,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    recipientName: (o.shippingAddressSnapshot as unknown as OrderAddress).recipientName,
    courierName: COURIER_NAMES[o.courierCode] ?? o.courierCode.toUpperCase(),
    serviceName: o.serviceName,
    itemCount: o.items.length,
    firstItem: first
      ? { name: first.productNameSnapshot, variantLabel: first.variantLabelSnapshot, imageUrl: first.imageUrlSnapshot, quantity: first.quantity }
      : null,
    net: sellerNet(o).net,
    respondBy: deadlineOf(o)?.toISOString() ?? null,
  };
}

export async function listSellerOrders(
  storeId: string,
  tab: SellerOrderTab,
  now: Date = new Date(),
): Promise<SellerOrderSummary[]> {
  await advanceDueForStore(storeId, now);
  const rows = await prisma.order.findMany({
    where: tabWhere(storeId, tab),
    // The "new" tab puts the most urgent (oldest payment) first.
    orderBy: tab === "new" ? [{ paidAt: "asc" }, { id: "asc" }] : { createdAt: "desc" },
    take: 100,
    include: { items: { orderBy: { id: "asc" } } },
  });
  return rows.map(toSellerOrderSummary);
}

export async function getSellerOrder(storeId: string, orderId: string, now: Date = new Date()): Promise<SellerOrderDetail> {
  if (!z.uuid().safeParse(orderId).success) throw notFound();
  await advanceDueForStore(storeId, now, orderId);
  const o = await prisma.order.findFirst({
    // Orders that never reached the seller stay invisible even by direct id.
    where: { id: orderId, storeId, paidAt: { not: null } },
    include: { items: { orderBy: { id: "asc" } }, shipment: true, store: { select: { name: true, city: true } } },
  });
  if (!o) throw notFound();
  const courierName = COURIER_NAMES[o.courierCode] ?? o.courierCode.toUpperCase();
  const address = o.shippingAddressSnapshot as unknown as OrderAddress;
  const net = sellerNet(o);
  return {
    id: o.id,
    invoiceNumber: o.invoiceNumber,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    buyerName: address.recipientName,
    items: o.items.map((i) => ({
      id: i.id,
      name: i.productNameSnapshot,
      variantLabel: i.variantLabelSnapshot,
      imageUrl: i.imageUrlSnapshot,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      subtotal: i.subtotal,
    })),
    address,
    courierCode: o.courierCode,
    courierName,
    serviceName: o.serviceName,
    note: o.buyerNote,
    money: { subtotal: o.subtotalAmount, storeDiscount: o.storeDiscount, platformFee: net.fee, net: net.net },
    respondBy: deadlineOf(o)?.toISOString() ?? null,
    cancelReason: o.cancelReason,
    tracking: o.shipment?.trackingNumber
      ? {
          trackingNumber: o.shipment.trackingNumber,
          courierName,
          events: visibleEvents((o.shipment.trackingHistory ?? []) as unknown as TrackingEvent[], now),
        }
      : null,
    history: Array.isArray(o.statusHistory) ? (o.statusHistory as unknown as SellerOrderDetail["history"]) : [],
    canAccept: o.status === "PAID",
    canShip: o.status === "PROCESSING",
    demo: isDemoMode(),
    store: { name: o.store.name, city: o.store.city },
  };
}
