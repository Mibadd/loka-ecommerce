import { formatRupiah } from "@/lib/money";

export type VoucherRule = {
  id: string;
  code: string;
  scope: "PLATFORM" | "STORE";
  storeId: string | null;
  discountType: "PERCENTAGE" | "FIXED" | "SHIPPING_FIXED";
  discountValue: number;
  maxDiscount: number | null;
  minPurchase: number;
  quota: number;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
};
export type StoreGroupInput = {
  storeId: string;
  items: { unitPrice: number; quantity: number }[];
  shippingCost: number;
  storeVoucher: VoucherRule | null;
};
export type PricedOrder = {
  storeId: string;
  subtotal: number;
  shippingCost: number;
  storeDiscount: number;
  platformDiscount: number;
  shippingDiscount: number;
  platformFee: number;
  total: number;
};
export type PricingError = { code: string; reason: string };
export type PricingResult = { orders: PricedOrder[]; grandTotal: number; errors: PricingError[] };

export const VOUCHER_REASONS = {
  notFound: "Voucher tidak ditemukan",
  inactive: "Voucher sudah tidak berlaku",
  quota: "Kuota voucher habis",
  scope: "Voucher tidak berlaku untuk toko ini",
  minPurchase: (min: number) => `Minimal belanja ${formatRupiah(min)}`,
} as const;

export const PLATFORM_FEE_RATE = 0.03;

export function validateVoucher(
  v: VoucherRule,
  ctx: { base: number; storeId?: string; now: Date },
): { ok: true } | { ok: false; reason: string } {
  if (!v.isActive || (v.startsAt && ctx.now < v.startsAt) || (v.endsAt && ctx.now > v.endsAt)) {
    return { ok: false, reason: VOUCHER_REASONS.inactive };
  }
  if (v.usedCount >= v.quota) return { ok: false, reason: VOUCHER_REASONS.quota };
  const isStoreContext = ctx.storeId !== undefined;
  const scopeOk = isStoreContext
    ? v.scope === "STORE" && v.storeId === ctx.storeId && v.discountType !== "SHIPPING_FIXED"
    : v.scope === "PLATFORM";
  if (!scopeOk) return { ok: false, reason: VOUCHER_REASONS.scope };
  if (ctx.base < v.minPurchase) return { ok: false, reason: VOUCHER_REASONS.minPurchase(v.minPurchase) };
  return { ok: true };
}

/**
 * Floor each share, then hand the leftover to the largest weights first (first on ties).
 * With `caps`, no share exceeds caps[i]; leftover flows to the next-largest uncapped index.
 * Precondition with caps: amount <= sum(caps). All-zero weights: leftover goes to index 0 first.
 */
export function allocateProportionally(amount: number, weights: number[], caps?: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((s, w) => s + w, 0);
  const capOf = (i: number) => (caps ? caps[i] : Infinity);
  const shares = weights.map((w, i) =>
    Math.min(sum > 0 ? Math.floor((amount * w) / sum) : 0, capOf(i)),
  );
  let leftover = amount - shares.reduce((s, x) => s + x, 0);
  const order = weights.map((_, i) => i).sort((i, j) => weights[j] - weights[i] || i - j);
  for (const i of order) {
    if (leftover <= 0) break;
    const add = Math.min(leftover, capOf(i) - shares[i]);
    if (add > 0) {
      shares[i] += add;
      leftover -= add;
    }
  }
  return shares;
}

function amountDiscount(v: VoucherRule, base: number): number {
  if (v.discountType === "FIXED") return Math.min(v.discountValue, base);
  const pct = Math.floor((base * v.discountValue) / 100);
  return Math.min(pct, v.maxDiscount ?? Infinity, base);
}

export function priceCheckout(
  groups: StoreGroupInput[],
  platformVoucher: VoucherRule | null,
  now: Date,
): PricingResult {
  const errors: PricingError[] = [];
  const orders: PricedOrder[] = groups.map((g) => {
    const subtotal = g.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    let storeDiscount = 0;
    if (g.storeVoucher) {
      const res = validateVoucher(g.storeVoucher, { base: subtotal, storeId: g.storeId, now });
      if (!res.ok) errors.push({ code: g.storeVoucher.code, reason: res.reason });
      else storeDiscount = amountDiscount(g.storeVoucher, subtotal);
    }
    return {
      storeId: g.storeId,
      subtotal,
      shippingCost: g.shippingCost,
      storeDiscount,
      platformDiscount: 0,
      shippingDiscount: 0,
      platformFee: Math.round(subtotal * PLATFORM_FEE_RATE),
      total: 0,
    };
  });

  if (platformVoucher && orders.length > 0) {
    const bases = orders.map((o) => o.subtotal - o.storeDiscount);
    const platformBase = bases.reduce((s, b) => s + b, 0);
    const res = validateVoucher(platformVoucher, { base: platformBase, now });
    if (!res.ok) {
      errors.push({ code: platformVoucher.code, reason: res.reason });
    } else if (platformVoucher.discountType === "SHIPPING_FIXED") {
      const totalShipping = orders.reduce((s, o) => s + o.shippingCost, 0);
      const amount = Math.min(
        platformVoucher.discountValue,
        platformVoucher.maxDiscount ?? platformVoucher.discountValue,
        totalShipping,
      );
      const parts = allocateProportionally(
        amount,
        orders.map((o) => o.shippingCost),
        orders.map((o) => o.shippingCost),
      );
      orders.forEach((o, i) => (o.shippingDiscount = parts[i]));
    } else {
      const amount = amountDiscount(platformVoucher, platformBase);
      const parts = allocateProportionally(amount, bases, bases);
      orders.forEach((o, i) => (o.platformDiscount = parts[i]));
    }
  }

  for (const o of orders) {
    o.total = Math.max(0, o.subtotal + o.shippingCost - o.storeDiscount - o.platformDiscount - o.shippingDiscount);
  }
  return { orders, grandTotal: orders.reduce((s, o) => s + o.total, 0), errors };
}
