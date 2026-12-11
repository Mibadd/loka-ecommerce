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
  // A row that has no value on an axis that now has options moves onto the first option of that axis,
  // so adding the first colour/size keeps the single existing variant (id, stock, SKU, ...).
  const carry = (v: string | null, list: string[]) => (v === null && list.length > 0 ? list[0] : v);
  const byPair = new Map<string, VariantRow>();
  const moved = existing.map((r) => ({ ...r, color: carry(r.color, colors), size: carry(r.size, sizes) }));
  // Rows that already sit on their exact pair take precedence over carried ones.
  for (const r of [...moved.filter((_, i) => moved[i].color === existing[i].color && moved[i].size === existing[i].size),
    ...moved.filter((_, i) => moved[i].color !== existing[i].color || moved[i].size !== existing[i].size)]) {
    const k = pairKey(r.color, r.size);
    if (!byPair.has(k)) byPair.set(k, r);
  }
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
