import type { QuoteGroup, ShippingChoice } from "@/lib/checkout";

/** Keep valid choices; otherwise preselect the cheapest Reguler option (or the cheapest of any service). */
export function pickDefaultShipping(
  groups: QuoteGroup[],
  current: Record<string, ShippingChoice | undefined> = {},
): Record<string, ShippingChoice> {
  const out: Record<string, ShippingChoice> = {};
  for (const g of groups) {
    const cur = current[g.store.id];
    const valid = cur && g.shippingOptions.some((o) => o.courierCode === cur.courierCode && o.service === cur.service);
    if (valid) {
      out[g.store.id] = cur;
      continue;
    }
    const pool = g.shippingOptions.filter((o) => o.service === "REG");
    const list = pool.length ? pool : g.shippingOptions;
    const best = [...list].sort((a, b) => a.cost - b.cost)[0];
    if (best) out[g.store.id] = { courierCode: best.courierCode, service: best.service };
  }
  return out;
}
