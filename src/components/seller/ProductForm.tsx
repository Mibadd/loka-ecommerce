"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SellerProductForm } from "@/lib/seller-products";
import type { VariantRow } from "@/lib/variant-matrix";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProductImagesField, type ProductImage } from "./ProductImagesField";
import { VariantMatrixEditor } from "./VariantMatrixEditor";

const selectCls =
  "h-10 w-full rounded-control border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type Values = {
  name: string;
  categoryId: string;
  description: string;
  weightGram: string;
  compareAtPrice: string;
  status: "ACTIVE" | "DRAFT";
  images: ProductImage[];
  variants: VariantRow[];
};

const NETWORK_ERROR = "Gagal terhubung ke server. Coba lagi.";
const DIGITS = /^\d+$/;

const EMPTY: Values = {
  name: "", categoryId: "", description: "", weightGram: "", compareAtPrice: "",
  status: "DRAFT", images: [], variants: [{ color: null, size: null, price: 0, stock: 0, isActive: true }],
};

const toValues = (p: SellerProductForm): Values => ({
  name: p.name,
  categoryId: p.categoryId,
  description: p.description,
  weightGram: String(p.weightGram),
  compareAtPrice: p.compareAtPrice === null ? "" : String(p.compareAtPrice),
  status: p.status,
  images: p.images,
  variants: p.variants,
});

function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
    <h2 className="font-heading text-base font-semibold">{title}</h2>
    {children}
  </section>
);

export function ProductForm({
  categories,
  product,
}: {
  categories: { id: string; name: string }[];
  product?: SellerProductForm;
}) {
  const router = useRouter();
  const [v, setV] = useState<Values>(product ? toValues(product) : EMPTY);
  // Remount the variant editor whenever the form is reloaded from the server.
  const [epoch, setEpoch] = useState(0);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [originalIds, setOriginalIds] = useState(() => product?.variants.map((r) => r.id) ?? []);
  const [conflict, setConflict] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const banned = product?.productStatus === "BANNED";

  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((p) => ({ ...p, [k]: val }));
  const text = (k: "name" | "categoryId" | "description" | "weightGram" | "compareAtPrice") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value);

  async function reload() {
    if (!product) return;
    try {
      const res = await fetch(`/api/seller/products/${product.id}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) return toast.error(json?.message ?? "Gagal memuat ulang produk");
      setV(toValues(json));
      setOriginalIds((json as SellerProductForm).variants.map((r) => r.id));
      setDrafts({});
      setEpoch((n) => n + 1);
      setConflict(false);
      setErrors({});
    } catch {
      toast.error(NETWORK_ERROR);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setConflict(false);

    const clientErrors: Record<string, string> = {};
    if (!DIGITS.test(v.weightGram.trim())) clientErrors.weightGram = "Wajib diisi dengan angka";
    if (v.compareAtPrice.trim() !== "" && !DIGITS.test(v.compareAtPrice.trim())) clientErrors.compareAtPrice = "Harus berupa angka";
    for (const [key, text] of Object.entries(drafts)) {
      if (!DIGITS.test(text)) clientErrors[`variants.${key}`] = "Wajib diisi dengan angka";
    }
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      toast.error("Periksa kembali isian yang ditandai");
      return;
    }

    setSaving(true);
    try {
      const body = {
        name: v.name,
        categoryId: v.categoryId,
        description: v.description,
        weightGram: Number(v.weightGram),
        compareAtPrice: v.compareAtPrice.trim() === "" ? null : Number(v.compareAtPrice),
        status: v.status,
        images: v.images,
        variants: v.variants.map((r) => ({ ...r, sku: r.sku?.trim() || undefined })),
      };
      const res = await fetch(product ? `/api/seller/products/${product.id}` : "/api/seller/products", {
        method: product ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (json?.code === "STOCK_CONFLICT") setConflict(true);
        else if (Array.isArray(json?.details)) {
          const next: Record<string, string> = {};
          for (const i of json.details as { path: (string | number)[]; message: string }[]) next[i.path.join(".")] ??= i.message;
          setErrors(next);
        }
        toast.error(json?.message ?? "Gagal menyimpan produk");
        return;
      }
      toast.success("Produk disimpan");
      if (product) await reload();
      else router.push("/seller/produk");
      router.refresh();
    } catch {
      toast.error(NETWORK_ERROR);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      {banned && (
        <p role="alert" className="rounded-card border border-danger bg-surface p-4 text-sm text-danger">
          Produk ini diblokir admin dan tidak dapat diaktifkan.
        </p>
      )}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning bg-surface p-4 text-sm">
          <span>Stok berubah sejak kamu membuka halaman ini (mungkin ada pesanan baru). Muat ulang untuk melihat stok terbaru.</span>
          <Button type="button" variant="outline" className="h-9 rounded-control" onClick={reload}>Muat ulang</Button>
        </div>
      )}

      <Section title="Info produk">
        <Field label="Nama produk" htmlFor="p-name" error={errors.name}>
          <Input id="p-name" className="h-10 rounded-control" value={v.name} onChange={text("name")} />
        </Field>
        <Field label="Kategori" htmlFor="p-cat" error={errors.categoryId}>
          <select id="p-cat" className={selectCls} value={v.categoryId} onChange={text("categoryId")}>
            <option value="">Pilih kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Deskripsi" htmlFor="p-desc" error={errors.description}>
          <Textarea id="p-desc" rows={5} value={v.description} onChange={text("description")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Harga coret (Rp, opsional)" htmlFor="p-compare" error={errors.compareAtPrice} hint="Harus lebih tinggi dari harga jual.">
            <Input id="p-compare" inputMode="numeric" className="h-10 rounded-control font-mono tabular-nums" value={v.compareAtPrice} onChange={text("compareAtPrice")} />
          </Field>
          <Field label="Status" htmlFor="p-status" error={errors.status}>
            <select id="p-status" className={selectCls} value={v.status} disabled={banned} onChange={(e) => set("status", e.target.value as Values["status"])}>
              <option value="DRAFT">Draf (tidak tampil)</option>
              <option value="ACTIVE">Aktif (tampil di toko)</option>
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Foto">
        <p className="text-sm text-ink-2">Unggah 1-8 foto. Bintang menandai foto utama.</p>
        <ProductImagesField images={v.images} onChange={(fn) => setV((p) => ({ ...p, images: fn(p.images) }))} error={errors.images} />
      </Section>

      <Section title="Varian">
        <VariantMatrixEditor
          key={epoch}
          rows={v.variants}
          onChange={(r) => set("variants", r)}
          onRebuild={(r) => { setDrafts({}); set("variants", r); }}
          drafts={drafts}
          onDraft={(k, t) => setDrafts((d) => ({ ...d, [k]: t }))}
          originalIds={originalIds}
          errors={errors}
        />
      </Section>

      <Section title="Pengiriman">
        <Field label="Berat (gram)" htmlFor="p-weight" error={errors.weightGram}>
          <Input id="p-weight" inputMode="numeric" className="h-10 w-40 rounded-control font-mono tabular-nums" value={v.weightGram} onChange={text("weightGram")} />
        </Field>
      </Section>

      <Button type="submit" disabled={saving} className="h-11 w-fit rounded-control bg-accent px-6 text-white hover:bg-accent-hover">
        {saving ? "Menyimpan..." : product ? "Simpan Perubahan" : "Simpan Produk"}
      </Button>
    </form>
  );
}
