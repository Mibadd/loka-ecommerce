"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Address } from "@prisma/client";
import { addressSchema, type AddressInput } from "@/lib/address-schema";
import { PROVINCES } from "@/lib/regions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const selectCls =
  "h-9 w-full rounded-control border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({ label, error, children, htmlFor }: { label: string; error?: string; children: React.ReactNode; htmlFor: string }) {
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

/** Create (no `address`) or edit an address through the addresses API. Calls `onSaved` with the stored row. */
export function AddressForm({
  address,
  onSaved,
  onCancel,
}: {
  address?: Address;
  onSaved: (a: Address) => void;
  onCancel?: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AddressInput>({
    resolver: zodResolver(addressSchema),
    defaultValues: address
      ? {
          label: address.label,
          recipientName: address.recipientName,
          phone: address.phone,
          province: address.province,
          city: address.city,
          district: address.district,
          postalCode: address.postalCode,
          fullAddress: address.fullAddress,
          isDefault: address.isDefault,
        }
      : { label: "Rumah", province: "", isDefault: false },
  });

  async function onSubmit(values: AddressInput) {
    setServerError(null);
    const res = await fetch(address ? `/api/addresses/${address.id}` : "/api/addresses", {
      method: address ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setServerError(json?.message ?? "Gagal menyimpan alamat");
      return;
    }
    onSaved(json as Address);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Label alamat" htmlFor="addr-label" error={errors.label?.message}>
          <Input id="addr-label" {...register("label")} placeholder="Rumah, Kantor" />
        </Field>
        <Field label="Nama penerima" htmlFor="addr-name" error={errors.recipientName?.message}>
          <Input id="addr-name" autoComplete="name" {...register("recipientName")} />
        </Field>
      </div>
      <Field label="Nomor telepon" htmlFor="addr-phone" error={errors.phone?.message}>
        <Input id="addr-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="081234567890" {...register("phone")} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provinsi" htmlFor="addr-province" error={errors.province?.message}>
          <select id="addr-province" className={selectCls} {...register("province")}>
            <option value="">Pilih provinsi</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Kota/Kabupaten" htmlFor="addr-city" error={errors.city?.message}>
          <Input id="addr-city" {...register("city")} />
        </Field>
        <Field label="Kecamatan" htmlFor="addr-district" error={errors.district?.message}>
          <Input id="addr-district" {...register("district")} />
        </Field>
        <Field label="Kode pos" htmlFor="addr-postal" error={errors.postalCode?.message}>
          <Input id="addr-postal" inputMode="numeric" maxLength={5} {...register("postalCode")} />
        </Field>
      </div>
      <Field label="Alamat lengkap" htmlFor="addr-full" error={errors.fullAddress?.message}>
        <Textarea id="addr-full" rows={3} placeholder="Nama jalan, nomor rumah, RT/RW" {...register("fullAddress")} />
      </Field>
      {!address?.isDefault && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--color-accent)]" {...register("isDefault")} />
          Jadikan alamat utama
        </label>
      )}
      {serverError && (
        <p role="alert" className="text-sm text-danger">
          {serverError}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="outline" className="h-10 rounded-control px-4" onClick={onCancel}>
            Batal
          </Button>
        )}
        <Button type="submit" disabled={isSubmitting} className="h-10 rounded-control bg-accent px-5 text-white hover:bg-accent-hover">
          {isSubmitting ? "Menyimpan..." : "Simpan Alamat"}
        </Button>
      </div>
    </form>
  );
}
