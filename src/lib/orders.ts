import { z } from "zod";
import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { advanceOrders, dueOrderWhere } from "@/lib/fulfillment";
import { COURIER_NAMES } from "@/lib/couriers";
import { isDemoMode } from "@/lib/demo";
import { visibleEvents, type TrackingEvent } from "@/lib/tracking";

export type OrderTab = "unpaid" | "processing" | "shipped" | "completed" | "cancelled";

export const ORDER_TABS: { value: OrderTab; label: string }[] = [
  { value: "unpaid", label: "Belum Bayar" },
  { value: "processing", label: "Diproses" },
  { value: "shipped", label: "Dikirim" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Dibatalkan" },
];

const TAB_STATUSES: Record<OrderTab, OrderStatus[]> = {
  unpaid: ["PENDING_PAYMENT"],
  processing: ["PAID", "PROCESSING"],
  shipped: ["SHIPPED", "DELIVERED"],
  completed: ["COMPLETED", "REFUND_REQUESTED", "REFUNDED"],
  cancelled: ["CANCELLED", "EXPIRED"],
};

/** Anything that is not a known tab (including arrays from repeated params) falls back to "unpaid". */
export function parseOrderTab(v: string | string[] | undefined): OrderTab {
  return typeof v === "string" && v in TAB_STATUSES ? (v as OrderTab) : "unpaid";
}

export { COURIER_NAMES };

export type OrderSummary = {
  id: string;
  invoiceNumber: string;
  status: OrderStatus;
  total: number;
  createdAt: Date;
  paymentId: string | null;
  storeName: string;
  storeSlug: string;
  itemCount: number;
  firstItem: { name: string; variantLabel: string; imageUrl: string | null; quantity: number } | null;
};

export type OrderAddress = {
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  fullAddress: string;
};
export type OrderDetail = {
  id: string;
  invoiceNumber: string;
  status: OrderStatus;
  createdAt: Date;
  paymentId: string | null;
  storeName: string;
  storeSlug: string;
  items: { id: string; name: string; variantLabel: string; imageUrl: string | null; unitPrice: number; quantity: number; subtotal: number; reviewId: string | null; canReview: boolean }[];
  address: OrderAddress;
  courierCode: string;
  courierName: string;
  serviceName: string;
  note: string | null;
  subtotal: number;
  shippingCost: number;
  storeDiscount: number;
  platformDiscount: number;
  shippingDiscount: number;
  total: number;
  statusHistory: { status: OrderStatus; at: string; note?: string }[];
  cancelReason: string | null;
  refundAmount: number;
  tracking: { trackingNumber: string; courierName: string; events: TrackingEvent[] } | null;
  canConfirm: boolean;
  autoCompleteAt: string | null;
  demo: boolean;
};

/** Time rules (seller timeout, delivery, auto-complete) are applied on read. A failure is logged, never thrown. */
async function advanceDueForBuyer(userId: string, now: Date, orderId?: string): Promise<void> {
  try {
    const due = await prisma.order.findMany({
      where: { buyerId: userId, ...(orderId ? { id: orderId } : {}), ...dueOrderWhere(now) },
      select: { id: true },
      take: 100,
    });
    await advanceOrders(due.map((o) => o.id), now);
  } catch (e) {
    console.error("[orders] advance-on-read failed", e);
  }
}

export async function listOrders(userId: string, tab: OrderTab, now: Date = new Date()): Promise<OrderSummary[]> {
  await advanceDueForBuyer(userId, now);
  const rows = await prisma.order.findMany({
    where: { buyerId: userId, status: { in: TAB_STATUSES[tab] } },
    orderBy: { createdAt: "desc" },
    include: { store: { select: { name: true, slug: true } }, items: { orderBy: { id: "asc" } } },
  });
  return rows.map((o) => {
    const first = o.items[0];
    return {
      id: o.id,
      invoiceNumber: o.invoiceNumber,
      status: o.status,
      total: o.totalAmount,
      createdAt: o.createdAt,
      paymentId: o.paymentId,
      storeName: o.store.name,
      storeSlug: o.store.slug,
      itemCount: o.items.length,
      firstItem: first
        ? {
            name: first.productNameSnapshot,
            variantLabel: first.variantLabelSnapshot,
            imageUrl: first.imageUrlSnapshot,
            quantity: first.quantity,
          }
        : null,
    };
  });
}

const notFound = () => new AppError("NOT_FOUND", "Pesanan tidak ditemukan", 404);

export async function getOrderForUser(userId: string, orderId: string, now: Date = new Date()): Promise<OrderDetail> {
  if (!z.uuid().safeParse(orderId).success) throw notFound();
  await advanceDueForBuyer(userId, now, orderId);
  const o = await prisma.order.findFirst({
    where: { id: orderId, buyerId: userId },
    include: {
      store: { select: { name: true, slug: true } },
      items: { orderBy: { id: "asc" }, include: { review: { select: { id: true } } } },
      shipment: true,
    },
  });
  if (!o) throw notFound();
  const courierName = COURIER_NAMES[o.courierCode] ?? o.courierCode.toUpperCase();
  const history = Array.isArray(o.statusHistory) ? (o.statusHistory as Prisma.JsonArray) : [];
  return {
    id: o.id,
    invoiceNumber: o.invoiceNumber,
    status: o.status,
    createdAt: o.createdAt,
    paymentId: o.paymentId,
    storeName: o.store.name,
    storeSlug: o.store.slug,
    items: o.items.map((i) => ({
      id: i.id,
      name: i.productNameSnapshot,
      variantLabel: i.variantLabelSnapshot,
      imageUrl: i.imageUrlSnapshot,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      subtotal: i.subtotal,
      reviewId: i.review?.id ?? null,
      canReview: o.status === "COMPLETED" && !i.review,
    })),
    address: o.shippingAddressSnapshot as unknown as OrderAddress,
    courierCode: o.courierCode,
    courierName,
    serviceName: o.serviceName,
    note: o.buyerNote,
    subtotal: o.subtotalAmount,
    shippingCost: o.shippingCost,
    storeDiscount: o.storeDiscount,
    platformDiscount: o.platformDiscount,
    shippingDiscount: o.shippingDiscount,
    total: o.totalAmount,
    statusHistory: history as unknown as OrderDetail["statusHistory"],
    cancelReason: o.cancelReason,
    refundAmount: o.refundAmount,
    tracking:
      o.shipment && o.shipment.trackingNumber
        ? {
            trackingNumber: o.shipment.trackingNumber,
            courierName,
            events: visibleEvents((o.shipment.trackingHistory ?? []) as unknown as TrackingEvent[], now),
          }
        : null,
    canConfirm: o.status === "SHIPPED" || o.status === "DELIVERED",
    autoCompleteAt: o.status === "DELIVERED" && o.autoCompleteAt ? o.autoCompleteAt.toISOString() : null,
    demo: isDemoMode(),
  };
}
