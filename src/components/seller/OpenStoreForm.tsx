"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { openStoreSchema, slugify } from "@/lib/store-schema";
import type { z } from "zod";
import { PROVINCES } from "@/lib/regions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Values = z.input<typeof openStoreSchema>;

const selectCls =
  "h-10 w-full rounded-control border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Err({ msg }: { msg?: string }) {
  return msg ? (
    <p role="alert" className="text-xs text-danger">
      {msg}
    </p>
  ) : null;
}

export function OpenStoreForm() {
  const router = useRouter();
  const [slugEdited, setSlugEdited] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(openStoreSchema), defaultValues: { province: "" } });

  const nameField = register("name");
  const slugField = register("slug", { onChange: () => setSlugEdited(true) });

  async function onSubmit(values: Values) {
    setServerError(null);
    const res = await fetch("/api/seller/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setServerError(json?.message ?? "Gagal membuka toko");
      return;
    }
    router.push("/seller");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="store-name">Nama toko</Label>
        <Input
          id="store-name"
          className="h-10 rounded-control"
          {...nameField}
          onChange={(e) => {
            void nameField.onChange(e);
            if (!slugEdited) setValue("slug", slugify(e.target.value), { shouldValidate: false });
          }}
        />
        <Err msg={errors.name?.message} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="store-slug">Alamat toko</Label>
        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-2">/toko/</span>
          <Input id="store-slug" className="h-10 rounded-control" {...slugField} />
        </div>
        <Err msg={errors.slug?.message} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="store-province">Provinsi</Label>
          <select id="store-province" className={selectCls} {...register("province")}>
            <option value="">Pilih provinsi</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <Err msg={errors.province?.message} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="store-city">Kota/Kabupaten</Label>
          <Input id="store-city" className="h-10 rounded-control" {...register("city")} />
          <Err msg={errors.city?.message} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="store-desc">Deskripsi (opsional)</Label>
        <Textarea id="store-desc" rows={4} {...register("description")} />
        <Err msg={errors.description?.message} />
      </div>
      {serverError && (
        <p role="alert" className="text-sm text-danger">
          {serverError}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting} className="h-11 rounded-control bg-accent px-5 text-white hover:bg-accent-hover">
        {isSubmitting ? "Membuka toko..." : "Buka Toko"}
      </Button>
    </form>
  );
}
