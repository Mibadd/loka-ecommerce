"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { buildVariantRows, renameOption, type VariantRow } from "@/lib/variant-matrix";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => x !== null))];

function ChipsInput({
  label,
  id,
  values,
  placeholder,
  onAdd,
  onRemove,
  onRename,
}: {
  label: string;
  id: string;
  values: string[];
  placeholder: string;
  onAdd: (v: string) => void;
  onRemove: (v: string) => void;
  onRename: (from: string, to: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const commit = () => {
    const v = draft.trim();
    if (v && !values.includes(v)) onAdd(v);
    setDraft("");
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        {values.map((v) => (
          <span key={v} className="flex items-center gap-1 rounded-control border border-border bg-muted pl-2 text-sm">
            <input
              aria-label={`Ubah nama ${label.toLowerCase()} ${v}`}
              defaultValue={v}
              size={Math.max(v.length, 3)}
              className="bg-transparent outline-none focus-visible:underline"
              onBlur={(e) => {
                const to = e.target.value.trim();
                if (!to || to === v || values.includes(to)) e.target.value = v;
                else onRename(v, to);
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
            />
            <button type="button" aria-label={`Hapus ${label.toLowerCase()} ${v}`} className="p-1.5 text-ink-2 hover:text-danger" onClick={() => onRemove(v)}>
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <Input
          id={id}
          value={draft}
          placeholder={placeholder}
          maxLength={30}
          className="h-9 w-44 rounded-control"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commit();
            }
          }}
        />
      </div>
    </div>
  );
}

const cell = "h-9 w-full rounded-control px-2 text-sm";

/** Colour and size chips plus the editable price/stock/SKU/active grid they generate. */
export function VariantMatrixEditor({
  rows,
  onChange,
  errors,
}: {
  rows: VariantRow[];
  onChange: (rows: VariantRow[]) => void;
  errors: Record<string, string>;
}) {
  const [colors, setColors] = useState(() => uniq(rows.map((r) => r.color)));
  const [sizes, setSizes] = useState(() => uniq(rows.map((r) => r.size)));

  const defaults = { price: rows.at(-1)?.price ?? 0, stock: 0 };
  const rebuild = (c: string[], s: string[]) => {
    setColors(c);
    setSizes(s);
    onChange(buildVariantRows(c, s, rows, defaults));
  };
  const patch = (i: number, p: Partial<VariantRow>) => onChange(rows.map((r, n) => (n === i ? { ...r, ...p } : r)));
  const num = (v: string) => (v === "" ? 0 : Math.max(0, Math.trunc(Number(v)) || 0));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <ChipsInput
          label="Warna" id="p-colors" values={colors} placeholder="Mis. Hitam, lalu Enter"
          onAdd={(v) => rebuild([...colors, v], sizes)}
          onRemove={(v) => rebuild(colors.filter((x) => x !== v), sizes)}
          onRename={(from, to) => { setColors(colors.map((x) => (x === from ? to : x))); onChange(renameOption(rows, "color", from, to)); }}
        />
        <ChipsInput
          label="Ukuran" id="p-sizes" values={sizes} placeholder="Mis. M, lalu Enter"
          onAdd={(v) => rebuild(colors, [...sizes, v])}
          onRemove={(v) => rebuild(colors, sizes.filter((x) => x !== v))}
          onRename={(from, to) => { setSizes(sizes.map((x) => (x === from ? to : x))); onChange(renameOption(rows, "size", from, to)); }}
        />
      </div>
      <p className="text-xs text-ink-2">
        Tanpa warna dan ukuran, produk punya satu varian. Varian yang pernah dipesan tidak dihapus, hanya dinonaktifkan.
      </p>
      {errors.variants && <p role="alert" className="text-xs text-danger">{errors.variants}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-2">
              <th className="py-1 pr-2 font-medium">Varian</th>
              <th className="px-1 py-1 font-medium">Harga (Rp)</th>
              <th className="px-1 py-1 font-medium">Stok</th>
              <th className="px-1 py-1 font-medium">SKU</th>
              <th className="py-1 pl-2 font-medium">Aktif</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const name = [r.color, r.size].filter(Boolean).join(" / ") || "Tanpa varian";
              const err = (k: string) => errors[`variants.${i}.${k}`];
              return (
                <tr key={r.id ?? `${r.color}|${r.size}`} className={`align-top ${r.isActive ? "" : "opacity-60"}`}>
                  <td className="py-1.5 pr-2">
                    <span className="font-medium">{name}</span>
                    {!r.isActive && <span className="block text-xs text-ink-2">Nonaktif</span>}
                    {(err("id") || err("size") || err("color")) && (
                      <span role="alert" className="block text-xs text-danger">{err("id") ?? err("size") ?? err("color")}</span>
                    )}
                  </td>
                  <td className="px-1 py-1.5">
                    <Input aria-label={`Harga ${name}`} inputMode="numeric" className={`${cell} font-mono tabular-nums`} value={r.price} onChange={(e) => patch(i, { price: num(e.target.value) })} />
                    {err("price") && <span role="alert" className="block text-xs text-danger">{err("price")}</span>}
                  </td>
                  <td className="px-1 py-1.5">
                    <Input aria-label={`Stok ${name}`} inputMode="numeric" className={`${cell} font-mono tabular-nums`} value={r.stock} onChange={(e) => patch(i, { stock: num(e.target.value) })} />
                    {(err("stock") || err("stockSeen")) && <span role="alert" className="block text-xs text-danger">{err("stock") ?? err("stockSeen")}</span>}
                  </td>
                  <td className="px-1 py-1.5">
                    <Input aria-label={`SKU ${name}`} className={`${cell} font-mono`} placeholder="Otomatis" value={r.sku ?? ""} onChange={(e) => patch(i, { sku: e.target.value.toUpperCase() })} />
                    {err("sku") && <span role="alert" className="block text-xs text-danger">{err("sku")}</span>}
                  </td>
                  <td className="py-1.5 pl-2">
                    <input type="checkbox" aria-label={`Aktifkan ${name}`} className="mt-2 size-4 accent-[var(--accent)]" checked={r.isActive} onChange={(e) => patch(i, { isActive: e.target.checked })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
