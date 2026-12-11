import { z } from "zod";
import type { OrderStatus, Prisma, ShipmentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/lib/demo";
import { formatRupiah } from "@/lib/money";
import { releaseEscrow } from "@/lib/wallet";
import { getZone, type CourierCode, type ServiceLevel } from "@/lib/shipping-simulator";
import { buildTrackingPlan, simulatedTrackingNumber, visibleEvents, type TrackingEvent } from "@/lib/tracking";

export const SELLER_RESPONSE_MS = 48 * 3600_000;
export const AUTO_COMPLETE_MS = 48 * 3600_000;

export type RejectReason = "OUT_OF_STOCK" | "STORE_CLOSED" | "OTHER";
export const REJECT_REASON_LABELS: Record<RejectReason, string> = {
  OUT_OF_STOCK: "Stok habis",
  STORE_CLOSED: "Toko tutup sementara",
  OTHER: "Lainnya",
};

export const rejectInputSchema = z.object({
  reason: z.enum(["OUT_OF_STOCK", "STORE_CLOSED", "OTHER"], { message: "Alasan penolakan tidak valid" }),
  note: z.string({ message: "Catatan tidak valid" }).trim().max(200, "Catatan maksimal 200 karakter").optional(),
});
export type RejectInput = z.input<typeof rejectInputSchema>;

export const shipInputSchema = z
  .object({
    trackingNumber: z
      .string({ message: "Nomor resi tidak valid" })
      .regex(/^[A-Za-z0-9]{5,30}$/, "Nomor resi harus 5 sampai 30 huruf atau angka")
      .optional(),
    simulatePickup: z.literal(true, { message: "Simulasi pickup tidak valid" }).optional(),
  })
  .refine((v) => v.trackingNumber !== undefined || v.simulatePickup === true, {
    message: "Isi nomor resi atau pilih simulasi pickup",
  });
export type ShipInput = z.input<typeof shipInputSchema>;

export const demoStepSchema = z.enum(["courier", "skip48h"], { message: "Langkah tidak valid" });
export type DemoStep = z.infer<typeof demoStepSchema>;

type StatusEntry = { status: OrderStatus; at: string; note?: string };
type Tx = Prisma.TransactionClient;

const TX_OPTIONS = { timeout: 15000 } as const;

const notFound = () => new AppError("NOT_FOUND", "Pesanan tidak ditemukan", 404);
const invalidState = () =>
  new AppError("INVALID_STATE", "Status pesanan sudah berubah. Muat ulang halaman.", 409);

const loadFull = (tx: Tx, orderId: string) =>
  tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      items: { orderBy: { variantId: "asc" }, include: { variant: { select: { productId: true } } } },
      shipment: true,
      store: { select: { city: true, province: true } },
    },
  });
type FullOrder = Awaited<ReturnType<typeof loadFull>>;

/** Row lock first, then a fresh read: whatever we decide on is the committed truth. */
async function lockOrder(tx: Tx, orderId: string): Promise<FullOrder> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw notFound();
  return loadFull(tx, orderId);
}

/** Ownership is immutable, so it is checked before the lock; the state check happens after. */
async function lockOwned(tx: Tx, orderId: string, owner: Prisma.OrderWhereInput): Promise<FullOrder> {
  if (!z.uuid().safeParse(orderId).success) throw notFound();
  const own = await tx.order.findFirst({ where: { id: orderId, ...owner }, select: { id: true } });
  if (!own) throw notFound();
  return lockOrder(tx, orderId);
}

const historyOf = (o: { statusHistory: Prisma.JsonValue }): StatusEntry[] =>
  Array.isArray(o.statusHistory) ? (o.statusHistory as unknown as StatusEntry[]) : [];

const entry = (status: OrderStatus, at: Date, note?: string): StatusEntry => ({
  status,
  at: at.toISOString(),
  ...(note ? { note } : {}),
});

/** Cancels a PAID order: stock goes back (ascending variant id), full refund. No voucher quota is returned. */
async function cancelPaidOrder(
  tx: Tx,
  o: FullOrder,
  by: "SELLER" | "SYSTEM",
  reason: string,
  now: Date,
): Promise<void> {
  const qty = new Map<string, number>();
  for (const it of o.items) qty.set(it.variantId, (qty.get(it.variantId) ?? 0) + it.quantity);
  for (const variantId of [...qty.keys()].sort()) {
    await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: qty.get(variantId)! } } });
  }
  await tx.order.update({
    where: { id: o.id },
    data: {
      status: "CANCELLED",
      cancelledBy: by,
      cancelReason: reason,
      refundAmount: o.totalAmount,
      statusHistory: [
        ...historyOf(o),
        entry("CANCELLED", now, `Dana ${formatRupiah(o.totalAmount)} dikembalikan ke pembeli (simulasi)`),
      ] as unknown as Prisma.InputJsonValue,
    },
  });
}

/** Every COMPLETED path: status, sold_count (ascending product id) and the escrow release, one transaction. */
async function completeOrder(
  tx: Tx,
  o: FullOrder,
  by: "BUYER" | "SYSTEM",
  now: Date,
  history: StatusEntry[],
): Promise<void> {
  await tx.order.update({
    where: { id: o.id },
    data: {
      status: "COMPLETED",
      completedAt: now,
      completedBy: by,
      statusHistory: history as unknown as Prisma.InputJsonValue,
    },
  });
  const sold = new Map<string, number>();
  for (const it of o.items) sold.set(it.variant.productId, (sold.get(it.variant.productId) ?? 0) + it.quantity);
  for (const productId of [...sold.keys()].sort()) {
    await tx.product.update({ where: { id: productId }, data: { soldCount: { increment: sold.get(productId)! } } });
  }
  // Order lock is held; releaseEscrow takes the store lock (order, then store).
  await releaseEscrow(tx, o.id, now);
}

/**
 * Manual actions first apply any due time rule (under the lock), then re-check the state.
 * `act` returns false when the state does not allow the action; INVALID_STATE is thrown only
 * after the transaction commits, so an auto-transition applied on the way persists.
 */
async function manualAction(
  orderId: string,
  owner: Prisma.OrderWhereInput,
  now: Date,
  act: (tx: Tx, o: FullOrder) => Promise<boolean>,
): Promise<void> {
  const ok = await prisma.$transaction(async (tx) => {
    await lockOwned(tx, orderId, owner);
    await advanceLocked(tx, orderId, now);
    return act(tx, await loadFull(tx, orderId));
  }, TX_OPTIONS);
  if (!ok) throw invalidState();
}

export async function acceptOrder(storeId: string, orderId: string, now: Date = new Date()): Promise<void> {
  await manualAction(orderId, { storeId }, now, async (tx, o) => {
    if (o.status !== "PAID") return false;
    await tx.order.update({
      where: { id: o.id },
      data: {
        status: "PROCESSING",
        acceptedAt: now,
        statusHistory: [...historyOf(o), entry("PROCESSING", now, "Pesanan diterima penjual")] as unknown as Prisma.InputJsonValue,
      },
    });
    return true;
  });
}

export async function rejectOrder(
  storeId: string,
  orderId: string,
  input: RejectInput,
  now: Date = new Date(),
): Promise<void> {
  const { reason, note } = rejectInputSchema.parse(input);
  const text = note ? `${REJECT_REASON_LABELS[reason]}: ${note}` : REJECT_REASON_LABELS[reason];
  await manualAction(orderId, { storeId }, now, async (tx, o) => {
    if (o.status !== "PAID") return false;
    await cancelPaidOrder(tx, o, "SELLER", text, now);
    return true;
  });
}

export async function shipOrder(
  storeId: string,
  orderId: string,
  input: ShipInput,
  now: Date = new Date(),
): Promise<void> {
  const parsed = shipInputSchema.parse(input);
  await manualAction(orderId, { storeId }, now, async (tx, o) => {
    if (o.status !== "PROCESSING") return false;
    const courierCode = o.courierCode as CourierCode;
    const addr = o.shippingAddressSnapshot as { city: string; province: string };
    const zone = getZone({ city: o.store.city, province: o.store.province }, { city: addr.city, province: addr.province });
    const plan = buildTrackingPlan({
      orderId: o.id,
      courierCode,
      service: o.serviceLevel as ServiceLevel,
      zone,
      originCity: o.store.city,
      destCity: addr.city,
      shippedAt: now,
    });
    const data = {
      courierCode: o.courierCode,
      serviceName: o.serviceName,
      trackingNumber: parsed.trackingNumber ?? simulatedTrackingNumber(courierCode, o.id),
      status: "IN_TRANSIT" as ShipmentStatus,
      trackingHistory: plan.events as unknown as Prisma.InputJsonValue,
      shippedAt: now,
      deliveredAt: null,
      plannedDeliveryAt: plan.plannedDeliveryAt,
    };
    await tx.shipment.upsert({ where: { orderId: o.id }, create: { orderId: o.id, ...data }, update: data });
    await tx.order.update({
      where: { id: o.id },
      data: {
        status: "SHIPPED",
        statusHistory: [...historyOf(o), entry("SHIPPED", now, "Pesanan dikirim")] as unknown as Prisma.InputJsonValue,
      },
    });
    return true;
  });
}

export async function confirmReceived(buyerId: string, orderId: string, now: Date = new Date()): Promise<void> {
  await manualAction(orderId, { buyerId }, now, async (tx, o) => {
    if (o.status === "COMPLETED") return true; // already done (e.g. auto-completed): idempotent
    if (o.status !== "SHIPPED" && o.status !== "DELIVERED") return false;
    const history = historyOf(o);
    if (o.status === "SHIPPED") {
      history.push(entry("DELIVERED", now, "Paket diterima"));
      // Drop the planned future events; the parcel counts as received now.
      const planned = Array.isArray(o.shipment?.trackingHistory) ? (o.shipment!.trackingHistory as unknown as TrackingEvent[]) : [];
      const happened = planned.filter((e) => e.status !== "DELIVERED" && Date.parse(e.at) <= now.getTime());
      const trackingHistory: TrackingEvent[] = [
        ...happened,
        { at: now.toISOString(), status: "DELIVERED", description: "Paket diterima" },
      ];
      await tx.shipment.updateMany({
        where: { orderId: o.id },
        data: {
          status: "DELIVERED",
          deliveredAt: now,
          trackingHistory: trackingHistory as unknown as Prisma.InputJsonValue,
        },
      });
    }
    history.push(entry("COMPLETED", now, "Pesanan dikonfirmasi pembeli"));
    await completeOrder(tx, o, "BUYER", now, history);
    return true;
  });
}

/** Orders where a time rule is due at `now`. Mirrors rules (a), (b) and (c) of advanceLocked. */
export function dueOrderWhere(now: Date): Prisma.OrderWhereInput {
  return {
    OR: [
      {
        status: "PAID",
        OR: [
          { respondBy: { lt: now } },
          { respondBy: null, paidAt: { lt: new Date(now.getTime() - SELLER_RESPONSE_MS) } },
        ],
      },
      { status: "SHIPPED", shipment: { is: { plannedDeliveryAt: { lte: now } } } },
      { status: "DELIVERED", autoCompleteAt: { lte: now } },
    ],
  };
}

/** Applies at most one due rule; returns false when none fired. Caller holds the order lock. */
async function applyOneRule(tx: Tx, o: FullOrder, now: Date): Promise<boolean> {
  if (o.status === "PAID") {
    const deadline = o.respondBy ?? (o.paidAt ? new Date(o.paidAt.getTime() + SELLER_RESPONSE_MS) : null);
    if (deadline && now.getTime() > deadline.getTime()) {
      await cancelPaidOrder(tx, o, "SYSTEM", "Penjual tidak merespons dalam 48 jam", now);
      return true;
    }
    return false;
  }
  if (o.status === "SHIPPED") {
    const planned = o.shipment?.plannedDeliveryAt;
    if (planned && now.getTime() >= planned.getTime()) {
      await tx.shipment.update({ where: { orderId: o.id }, data: { status: "DELIVERED", deliveredAt: planned } });
      await tx.order.update({
        where: { id: o.id },
        data: {
          status: "DELIVERED",
          autoCompleteAt: new Date(planned.getTime() + AUTO_COMPLETE_MS),
          statusHistory: [...historyOf(o), entry("DELIVERED", planned, "Paket diterima")] as unknown as Prisma.InputJsonValue,
        },
      });
      return true;
    }
    return false;
  }
  if (o.status === "DELIVERED" && o.autoCompleteAt && now.getTime() >= o.autoCompleteAt.getTime()) {
    await completeOrder(tx, o, "SYSTEM", now, [
      ...historyOf(o),
      entry("COMPLETED", now, "Pesanan selesai otomatis"),
    ]);
    return true;
  }
  return false;
}

/** Keeps shipment.status in step with the tracking events visible at `now`. */
async function syncShipmentStatus(tx: Tx, o: FullOrder, now: Date): Promise<void> {
  if (o.status !== "SHIPPED" || !o.shipment) return;
  const latest = visibleEvents(o.shipment.trackingHistory as unknown as TrackingEvent[], now)[0];
  const status: ShipmentStatus = latest?.status ?? "IN_TRANSIT";
  if (status !== o.shipment.status) await tx.shipment.update({ where: { orderId: o.id }, data: { status } });
}

/** Rules (a), (b), (c) until none fires. Caller holds the order lock. */
async function advanceLocked(tx: Tx, orderId: string, now: Date): Promise<OrderStatus> {
  let o = await loadFull(tx, orderId);
  while (await applyOneRule(tx, o, now)) o = await loadFull(tx, orderId);
  await syncShipmentStatus(tx, o, now);
  return o.status;
}

export async function advanceOrder(orderId: string, now: Date = new Date()): Promise<OrderStatus> {
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    return advanceLocked(tx, orderId, now);
  }, TX_OPTIONS);
}

/** Each order in its own transaction; a failure is logged and skipped. */
export async function advanceOrders(orderIds: string[], now: Date = new Date()): Promise<void> {
  for (const id of orderIds) {
    try {
      await advanceOrder(id, now);
    } catch (e) {
      console.error(`[fulfillment] advance failed for ${id}`, e);
    }
  }
}

export async function demoAdvance(
  userId: string,
  orderId: string,
  step: DemoStep,
  now: Date = new Date(),
): Promise<{ orderId: string; status: OrderStatus }> {
  if (!isDemoMode()) throw new AppError("NOT_FOUND", "Tidak ditemukan", 404);
  return prisma.$transaction(async (tx) => {
    const first = await lockOwned(tx, orderId, { OR: [{ buyerId: userId }, { store: { ownerId: userId } }] });
    // Due rules first: a step that finds the order already moved on reports the new state.
    const settled = await advanceLocked(tx, first.id, now);
    if (settled !== first.status) return { orderId: first.id, status: settled };
    const o = first;
    if (step === "courier") {
      const events = Array.isArray(o.shipment?.trackingHistory) ? [...(o.shipment!.trackingHistory as unknown as TrackingEvent[])] : [];
      const idx = o.status === "SHIPPED" ? events.findIndex((e) => Date.parse(e.at) > now.getTime()) : -1;
      if (idx < 0) throw invalidState();
      events[idx] = { ...events[idx], at: now.toISOString() };
      await tx.shipment.update({
        where: { orderId: o.id },
        data: {
          trackingHistory: events as unknown as Prisma.InputJsonValue,
          ...(idx === events.length - 1 ? { plannedDeliveryAt: now } : {}),
        },
      });
    } else if (o.status === "PAID") {
      await tx.order.update({ where: { id: o.id }, data: { respondBy: new Date(now.getTime() - 1) } });
    } else if (o.status === "DELIVERED") {
      await tx.order.update({ where: { id: o.id }, data: { autoCompleteAt: now } });
    } else {
      throw invalidState();
    }
    return { orderId: o.id, status: await advanceLocked(tx, o.id, now) };
  }, TX_OPTIONS);
}
