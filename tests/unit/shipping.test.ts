import { describe, it, expect } from "vitest";
import { getZone, getShippingOptions } from "@/lib/shipping-simulator";

const jaksel = { city: "Jakarta Selatan", province: "DKI Jakarta" };
const jakbar = { city: "Jakarta Barat", province: "DKI Jakarta" };
const surabaya = { city: "Surabaya", province: "Jawa Timur" };

describe("getZone", () => {
  it("classifies zones", () => {
    expect(getZone(jaksel, jakbar)).toBe("REGIONAL");
    expect(getZone({ city: "Bandung", province: "Jawa Barat" }, jakbar)).toBe("REGIONAL");
    expect(getZone(jaksel, surabaya)).toBe("JAVA");
    expect(
      getZone({ city: "Tangerang Selatan", province: "Banten" }, { city: "Makassar", province: "Sulawesi Selatan" }),
    ).toBe("OUTER");
    expect(
      getZone({ city: "Bandung", province: "Jawa Barat" }, { city: "bandung ", province: "Jawa Barat" }),
    ).toBe("SAME_CITY");
  });
});

describe("getShippingOptions", () => {
  const find = (opts: ReturnType<typeof getShippingOptions>, c: string, s: string) =>
    opts.find((o) => o.courierCode === c && o.service === s);

  it("Jakarta Selatan -> Surabaya 320g", () => {
    const opts = getShippingOptions({ origin: jaksel, dest: surabaya, weightGram: 320 });
    expect(find(opts, "jne", "REG")?.cost).toBe(18000);
    expect(find(opts, "jnt", "REG")?.cost).toBe(17500);
    expect(find(opts, "sicepat", "REG")?.cost).toBe(17000);
    expect(find(opts, "jne", "NEXTDAY")?.cost).toBe(32500);
    expect(opts.some((o) => o.service === "INSTANT")).toBe(false);
  });

  it("regional 1500g has INSTANT", () => {
    const opts = getShippingOptions({ origin: jaksel, dest: jakbar, weightGram: 1500 });
    expect(find(opts, "jne", "REG")?.cost).toBe(22000);
    expect(find(opts, "jne", "INSTANT")?.cost).toBe(40000);
  });

  it("no INSTANT above 5000g", () => {
    const opts = getShippingOptions({ origin: jaksel, dest: jakbar, weightGram: 6000 });
    expect(opts.some((o) => o.service === "INSTANT")).toBe(false);
  });
});
