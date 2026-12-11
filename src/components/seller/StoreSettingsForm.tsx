"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Store } from "@prisma/client";
import { BANKS } from "@/lib/store-schema";
import { PROVINCES } from "@/lib/regions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploadField } from "./ImageUploadField";

const selectCls =
  "h-10 w-full rounded-control border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type Settings = Pick<
  Store,
  | "name" | "description" | "province" | "city" | "operatingHours" | "logoUrl" | "bannerUrl"
  | "bankName" | "bankAccountNumber" | "bankAccountName"
>;

function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function StoreSettingsForm({ store }: { store: Settings }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: store.name,
    description: store.description ?? "",
    province: store.province,
    city: store.city,
    operatingHours: store.operatingHours ?? "",
    bankName: store.bankName ?? "",
    bankAccountNumber: store.bankAccountNumber ?? "",
    bankAccountName: store.bankAccountName ?? "",
  });
  const [logoUrl, setLogoUrl] = useState<string | null>(store.logoUrl);
  const [bannerUrl, setBannerUrl] = useState<string | null>(store.bannerUrl);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const blank = (s: string) => (s.trim() === "" ? null : s.trim());
    const res = await fetch("/api/seller/store", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: v.name,
        description: blank(v.description),
        province: v.province,
        city: v.city,
        operatingHours: blank(v.operatingHours),
        logoUrl,
        bannerUrl,
        bankName: blank(v.bankName),
        bankAccountNumber: blank(v.bankAccountNumber),
        bankAccountName: blank(v.bankAccountName),
      }),
    });
    const json = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      if (Array.isArray(json?.details)) {
        const next: Record<string, string> = {};
        for (const i of json.details as { path: (string | number)[]; message: string }[]) next[String(i.path[0])] ??= i.message;
        setErrors(next);
      }
      toast.error(json?.message ?? "Gagal menyimpan pengaturan");
      return;
    }
    toast.success("Pengaturan toko disimpan");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
        <h2 className="font-heading text-base font-semibold">Profil toko</h2>
        <div className="flex flex-wrap gap-6">
          <ImageUploadField label="Logo toko" purpose="store-logo" value={logoUrl} onChange={setLogoUrl} />
          <ImageUploadField label="Banner toko" purpose="store-banner" value={bannerUrl} onChange={setBannerUrl} shape="wide" />
        </div>
        {(errors.logoUrl || errors.bannerUrl) && (
          <p role="alert" className="text-xs text-danger">{errors.logoUrl ?? errors.bannerUrl}</p>
        )}
        <Field label="Nama toko" htmlFor="s-name" error={errors.name}>
          <Input id="s-name" className="h-10 rounded-control" value={v.name} onChange={set("name")} />
        </Field>
        <Field label="Deskripsi" htmlFor="s-desc" error={errors.description}>
          <Textarea id="s-desc" rows={4} value={v.description} onChange={set("description")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Provinsi" htmlFor="s-province" error={errors.province}>
            <select id="s-province" className={selectCls} value={v.province} onChange={set("province")}>
              <option value="">Pilih provinsi</option>
              {PROVINCES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Kota/Kabupaten" htmlFor="s-city" error={errors.city}>
            <Input id="s-city" className="h-10 rounded-control" value={v.city} onChange={set("city")} />
          </Field>
        </div>
        <Field label="Jam operasional" htmlFor="s-hours" error={errors.operatingHours}>
          <Input id="s-hours" className="h-10 rounded-control" placeholder="Senin - Sabtu, 09.00 - 17.00" value={v.operatingHours} onChange={set("operatingHours")} />
        </Field>
      </section>

      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
        <div>
          <h2 className="font-heading text-base font-semibold">Rekening bank</h2>
          <p className="text-sm text-ink-2">Dipakai untuk penarikan saldo. Kosongkan semua kolom bila belum ingin mengisi.</p>
        </div>
        <Field label="Bank" htmlFor="s-bank" error={errors.bankName}>
          <select id="s-bank" className={selectCls} value={v.bankName} onChange={set("bankName")}>
            <option value="">Pilih bank</option>
            {BANKS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nomor rekening" htmlFor="s-acc" error={errors.bankAccountNumber}>
            <Input id="s-acc" inputMode="numeric" className="h-10 rounded-control font-mono tabular-nums" value={v.bankAccountNumber} onChange={set("bankAccountNumber")} />
          </Field>
          <Field label="Nama pemilik rekening" htmlFor="s-accname" error={errors.bankAccountName}>
            <Input id="s-accname" className="h-10 rounded-control" value={v.bankAccountName} onChange={set("bankAccountName")} />
          </Field>
        </div>
      </section>

      <Button type="submit" disabled={saving} className="h-11 w-fit rounded-control bg-accent px-6 text-white hover:bg-accent-hover">
        {saving ? "Menyimpan..." : "Simpan Pengaturan"}
      </Button>
    </form>
  );
}
