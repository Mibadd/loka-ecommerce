import { describe, it, expect } from "vitest";
import {
  allocateProportionally,
  priceCheckout,
  validateVoucher,
  type StoreGroupInput,
  type VoucherRule,
} from "@/lib/pricing";

const now = new Date("2026-12-11T00:00:00Z");

const base: Omit<VoucherRule, "id" | "code"> = {
  scope: "PLATFORM",
  storeId: null,
  discountType: "PERCENTAGE",
  discountValue: 0,
  maxDiscount: null,
  minPurchase: 0,
  quota: 1000,
  usedCount: 0,
  startsAt: null,
  endsAt: null,
  isActive: true,
};
const LOKABARU: VoucherRule = { ...base, id: "v1", code: "LOKABARU", discountValue: 15, maxDiscount: 50000, minPurchase: 200000 };
const GRATISONGKIR: VoucherRule = {
  ...base, id: "v2", code: "GRATISONGKIR", discountType: "SHIPPING_FIXED", discountValue: 25000, maxDiscount: 25000, minPurchase: 150000,
};
const HEMAT50K: VoucherRule = {
  ...base, id: "v3", code: "HEMAT50K", scope: "STORE", storeId: "LKE", discountType: "FIXED", discountValue: 50000, maxDiscount: 50000, minPurchase: 450000,
};

const group = (storeId: string, subtotal: number, shippingCost: number, storeVoucher: VoucherRule | null = null): StoreGroupInput => ({
  storeId, items: [{ unitPrice: subtotal, quantity: 1 }], shippingCost, storeVoucher,
});

describe("allocateProportionally", () => {
  it("splits with remainder to largest weight", () => {
    expect(allocateProportionally(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateProportionally(50, [0, 0])).toEqual([50, 0]);
    expect(allocateProportionally(10, [300000, 100000])).toEqual([8, 2]);
  });
});

describe("priceCheckout", () => {
  it("no vouchers", () => {
    const r = priceCheckout(
      [{ storeId: "LKE", items: [{ unitPrice: 189000, quantity: 2 }], shippingCost: 18000, storeVoucher: null }],
      null, now,
    );
    expect(r.orders[0].subtotal).toBe(378000);
    expect(r.orders[0].total).toBe(396000);
    expect(r.orders[0].platformFee).toBe(11340);
    expect(r.grandTotal).toBe(396000);
    expect(r.errors).toEqual([]);
  });

  it("empty groups", () => {
    expect(priceCheckout([], null, now)).toEqual({ orders: [], grandTotal: 0, errors: [] });
  });

  it("HEMAT50K store voucher", () => {
    const ok = priceCheckout([group("LKE", 498000, 18000, HEMAT50K)], null, now);
    expect(ok.orders[0].storeDiscount).toBe(50000);
    expect(ok.orders[0].total).toBe(498000 - 50000 + 18000);

    const low = priceCheckout([group("LKE", 449000, 18000, HEMAT50K)], null, now);
    expect(low.orders[0].storeDiscount).toBe(0);
    expect(low.errors).toEqual([{ code: "HEMAT50K", reason: "Minimal belanja Rp450.000" }]);

    const other = priceCheckout([group("OTH", 498000, 18000, HEMAT50K)], null, now);
    expect(other.orders[0].storeDiscount).toBe(0);
    expect(other.errors).toEqual([{ code: "HEMAT50K", reason: "Voucher tidak berlaku untuk toko ini" }]);
  });

  it("LOKABARU across two stores", () => {
    const r = priceCheckout([group("A", 300000, 10000), group("B", 100000, 10000)], LOKABARU, now);
    expect(r.orders.map((o) => o.platformDiscount)).toEqual([37500, 12500]);
    expect(r.errors).toEqual([]);
  });

  it("GRATISONGKIR allocates by shipping", () => {
    const r = priceCheckout([group("A", 120000, 18000), group("B", 80000, 11000)], GRATISONGKIR, now);
    expect(r.orders.map((o) => o.shippingDiscount)).toEqual([15518, 9482]);
  });

  it("quota and expiry errors", () => {
    const full = priceCheckout([group("A", 300000, 10000)], { ...LOKABARU, usedCount: 1000 }, now);
    expect(full.errors).toEqual([{ code: "LOKABARU", reason: "Kuota voucher habis" }]);
    expect(full.orders[0].platformDiscount).toBe(0);
    const expired = priceCheckout([group("A", 300000, 10000)], { ...LOKABARU, endsAt: new Date("2026-12-01") }, now);
    expect(expired.errors).toEqual([{ code: "LOKABARU", reason: "Voucher sudah tidak berlaku" }]);
  });

  it("STORE voucher as platform voucher is rejected; grand total consistent and non-negative", () => {
    const r = priceCheckout([group("LKE", 500000, 0, { ...HEMAT50K, discountValue: 9999999, maxDiscount: null })], HEMAT50K, now);
    expect(r.errors.some((e) => e.reason === "Voucher tidak berlaku untuk toko ini")).toBe(true);
    expect(r.grandTotal).toBe(r.orders.reduce((s, o) => s + o.total, 0));
    for (const o of r.orders) expect(o.total).toBeGreaterThanOrEqual(0);
  });
});

describe("validateVoucher", () => {
  it("ok case", () => {
    expect(validateVoucher(LOKABARU, { base: 300000, now })).toEqual({ ok: true });
  });
});

describe("allocation invariants", () => {
  it("sums to amount with and without caps", () => {
    const sets: [number, number[]][] = [[2, [1, 1, 1]], [1499, [500, 500, 500]], [97, [3, 7, 11, 13]], [5, [0, 0, 0]], [1, [5, 5]]];
    for (const [amt, w] of sets) {
      const plain = allocateProportionally(amt, w);
      expect(plain.reduce((a, b) => a + b, 0)).toBe(amt);
      const caps = w.map((x) => Math.max(x, Math.ceil(amt / w.length)));
      const capped = allocateProportionally(amt, w, caps);
      expect(capped.reduce((a, b) => a + b, 0)).toBe(amt);
      capped.forEach((x, i) => expect(x).toBeLessThanOrEqual(caps[i]));
    }
  });

  it("shipping 1499 over [500,500,500] loses nothing", () => {
    const v: VoucherRule = { ...GRATISONGKIR, discountValue: 1499, maxDiscount: null, minPurchase: 0 };
    const r = priceCheckout([group("A", 1000, 500), group("B", 1000, 500), group("C", 1000, 500)], v, now);
    const d = r.orders.map((o) => o.shippingDiscount);
    expect(d.reduce((a, b) => a + b, 0)).toBe(1499);
    d.forEach((x) => expect(x).toBeLessThanOrEqual(500));
  });

  it("platform FIXED never exceeds an order base; totals reconcile", () => {
    const v: VoucherRule = { ...LOKABARU, discountType: "FIXED", discountValue: 100000, maxDiscount: null, minPurchase: 0 };
    const r = priceCheckout([group("A", 1, 0), group("B", 99999, 0), group("C", 50000, 7000)], v, now);
    expect(r.orders[0].platformDiscount).toBeLessThanOrEqual(1);
    for (const o of r.orders) {
      expect(o.total).toBe(o.subtotal + o.shippingCost - o.storeDiscount - o.platformDiscount - o.shippingDiscount);
    }
    expect(r.orders.reduce((s, o) => s + o.platformDiscount, 0)).toBe(100000);
  });
});

describe("voucher scope and min purchase", () => {
  const msg = "Voucher tidak berlaku untuk toko ini";
  it("STORE SHIPPING_FIXED rejected as store voucher", () => {
    const v: VoucherRule = { ...HEMAT50K, discountType: "SHIPPING_FIXED", minPurchase: 0 };
    const r = priceCheckout([group("LKE", 500000, 18000, v)], null, now);
    expect(r.errors).toEqual([{ code: "HEMAT50K", reason: msg }]);
    expect(r.orders[0].storeDiscount + r.orders[0].shippingDiscount).toBe(0);
  });
  it("PLATFORM voucher as store voucher rejected", () => {
    const r = priceCheckout([group("LKE", 500000, 18000, LOKABARU)], null, now);
    expect(r.errors).toEqual([{ code: "LOKABARU", reason: msg }]);
  });
  it("platform minPurchase uses post-store-discount base", () => {
    // 230000 - 50000 = 180000 < 200000
    const store: VoucherRule = { ...HEMAT50K, minPurchase: 0 };
    const r = priceCheckout([group("LKE", 230000, 0, store)], LOKABARU, now);
    expect(r.orders[0].storeDiscount).toBe(50000);
    expect(r.errors).toEqual([{ code: "LOKABARU", reason: "Minimal belanja Rp200.000" }]);
    expect(r.orders[0].platformDiscount).toBe(0);
  });
});
