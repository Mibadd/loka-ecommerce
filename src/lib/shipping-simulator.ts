import { regionOf } from "@/lib/regions";

export type CourierCode = "jne" | "jnt" | "sicepat";
export type ServiceLevel = "REG" | "NEXTDAY" | "INSTANT";
export type Zone = "SAME_CITY" | "REGIONAL" | "JAVA" | "OUTER";
export type ShippingOption = {
  courierCode: CourierCode;
  courierName: string;
  service: ServiceLevel;
  serviceName: string;
  cost: number;
  etd: string;
};

type Place = { city: string; province: string };

const BASE_PER_KG: Record<Zone, number> = { SAME_CITY: 9000, REGIONAL: 11000, JAVA: 18000, OUTER: 32000 };
const REG_ETD: Record<Zone, string> = {
  SAME_CITY: "1-2 hari",
  REGIONAL: "1-2 hari",
  JAVA: "2-4 hari",
  OUTER: "3-6 hari",
};
// multipliers in percent to keep arithmetic in integers
const COURIERS: { code: CourierCode; name: string; pct: number }[] = [
  { code: "jne", name: "JNE", pct: 100 },
  { code: "jnt", name: "J&T Express", pct: 95 },
  { code: "sicepat", name: "SiCepat", pct: 92 },
];
const INSTANT_FLAT: Partial<Record<Zone, number>> = { SAME_CITY: 25000, REGIONAL: 40000 };
const INSTANT_MAX_GRAM = 5000;

const norm = (s: string) => s.trim().toLowerCase();

export function getZone(origin: Place, dest: Place): Zone {
  if (norm(origin.city) === norm(dest.city)) return "SAME_CITY";
  const a = regionOf(origin.city, origin.province);
  const b = regionOf(dest.city, dest.province);
  const west = (r: string) => r === "JABODETABEK" || r === "JABAR";
  if (west(a) && west(b)) return "REGIONAL";
  if (a !== "OUTER" && b !== "OUTER") return "JAVA";
  return "OUTER";
}

/** ceil(n * pctTotal / 10000) rounded up to a multiple of 500, all integer math. */
function roundUp500(value: number, pctTotal: number): number {
  const scaled = value * pctTotal; // value * pct/10000
  const exact = Math.ceil(scaled / 10000);
  return Math.ceil(exact / 500) * 500;
}

export function getShippingOptions(input: { origin: Place; dest: Place; weightGram: number }): ShippingOption[] {
  const zone = getZone(input.origin, input.dest);
  const kg = Math.max(1, Math.ceil(input.weightGram / 1000));
  const base = BASE_PER_KG[zone] * kg;
  const options: ShippingOption[] = [];
  for (const c of COURIERS) {
    options.push({
      courierCode: c.code,
      courierName: c.name,
      service: "REG",
      serviceName: "Reguler",
      cost: roundUp500(base, c.pct * 100),
      etd: REG_ETD[zone],
    });
    options.push({
      courierCode: c.code,
      courierName: c.name,
      service: "NEXTDAY",
      serviceName: "Next Day",
      cost: roundUp500(base, c.pct * 180),
      etd: "1 hari",
    });
    const flat = INSTANT_FLAT[zone];
    if (flat !== undefined && input.weightGram <= INSTANT_MAX_GRAM) {
      options.push({
        courierCode: c.code,
        courierName: c.name,
        service: "INSTANT",
        serviceName: "Instant",
        cost: roundUp500(flat, c.pct * 100),
        etd: "3-6 jam",
      });
    }
  }
  return options;
}
