import { describe, expect, it } from "vitest";
import { buildVariantRows, renameOption, type VariantRow } from "@/lib/variant-matrix";

const d = { price: 100000, stock: 10 };

describe("buildVariantRows", () => {
  it("builds the cross product in colour-major order", () => {
    const rows = buildVariantRows(["Hitam", "Putih"], ["S", "M"], [], d);
    expect(rows.map((r) => `${r.color}-${r.size}`)).toEqual(["Hitam-S", "Hitam-M", "Putih-S", "Putih-M"]);
    expect(rows.every((r) => r.price === 100000 && r.stock === 10 && r.isActive)).toBe(true);
  });

  it("returns one null/null row when both axes are empty", () => {
    const rows = buildVariantRows([], [], [], d);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ color: null, size: null });
  });

  it("uses a single null for an empty axis", () => {
    const rows = buildVariantRows([], ["S", "M"], [], d);
    expect(rows.map((r) => [r.color, r.size])).toEqual([[null, "S"], [null, "M"]]);
  });

  it("keeps existing rows matched by pair and drops pairs that disappeared", () => {
    const existing: VariantRow[] = [
      { id: "v1", color: "Hitam", size: "S", price: 120000, stock: 3, stockSeen: 3, sku: "ABC-0001", isActive: false },
      { id: "v2", color: "Merah", size: "S", price: 90000, stock: 1, stockSeen: 1, isActive: true },
    ];
    const rows = buildVariantRows(["Hitam"], ["S", "M"], existing, d);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: "v1", price: 120000, stock: 3, stockSeen: 3, sku: "ABC-0001", isActive: false });
    expect(rows[1]).toMatchObject({ size: "M", price: 100000 });
    expect(rows[1].id).toBeUndefined();
  });
});

describe("renameOption", () => {
  it("relabels the axis and keeps ids", () => {
    const rows: VariantRow[] = [
      { id: "v1", color: "Hitam", size: "S", price: 1, stock: 1, isActive: true },
      { id: "v2", color: "Putih", size: "S", price: 1, stock: 1, isActive: true },
    ];
    const out = renameOption(rows, "color", "Hitam", "Black");
    expect(out[0]).toMatchObject({ id: "v1", color: "Black" });
    expect(out[1]).toMatchObject({ id: "v2", color: "Putih" });
  });
});
