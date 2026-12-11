export type VariantRow = {
  id?: string;
  color: string | null;
  size: string | null;
  price: number;
  stock: number;
  stockSeen?: number;
  sku?: string;
  isActive: boolean;
};

const pairKey = (color: string | null, size: string | null) => `${color ?? ""}\u0000${size ?? ""}`;

/**
 * Cross product of colours and sizes. An empty axis becomes a single `null`.
 * Rows already present for a (colour,size) pair are kept as they are; new pairs get the
 * defaults; pairs that are gone are dropped (the server deletes or deactivates them).
 */
export function buildVariantRows(
  colors: string[],
  sizes: string[],
  existing: VariantRow[],
  defaults: { price: number; stock: number },
): VariantRow[] {
  const byPair = new Map(existing.map((r) => [pairKey(r.color, r.size), r]));
  const cs: (string | null)[] = colors.length > 0 ? colors : [null];
  const ss: (string | null)[] = sizes.length > 0 ? sizes : [null];
  const rows: VariantRow[] = [];
  for (const color of cs) {
    for (const size of ss) {
      rows.push(
        byPair.get(pairKey(color, size)) ?? { color, size, price: defaults.price, stock: defaults.stock, isActive: true },
      );
    }
  }
  return rows;
}

/** Relabels one option value on every row, keeping ids and everything else. */
export function renameOption(rows: VariantRow[], axis: "color" | "size", from: string, to: string): VariantRow[] {
  return rows.map((r) => (r[axis] === from ? { ...r, [axis]: to } : r));
}
