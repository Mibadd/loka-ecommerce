"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  fullName: z.string().trim().min(2, "Nama minimal 2 karakter").max(80, "Nama maksimal 80 karakter"),
  phone: z
    .string()
    .trim()
    .regex(/^(\+62|0)8\d{7,12}$/, "Nomor telepon tidak valid")
    .or(z.literal("")),
});
type Values = z.infer<typeof schema>;

export function ProfileForm({ email, fullName, phone }: { email: string; fullName: string; phone: string | null }) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { fullName, phone: phone ?? "" } });

  async function onSubmit(v: Values) {
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      toast.error(json?.message ?? "Gagal menyimpan profil");
      return;
    }
    toast.success("Profil disimpan");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex max-w-md flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} readOnly disabled className="h-10 rounded-control" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fullName">Nama lengkap</Label>
        <Input id="fullName" className="h-10 rounded-control" aria-invalid={!!errors.fullName} {...register("fullName")} />
        {errors.fullName && <p role="alert" className="text-xs text-danger">{errors.fullName.message}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="phone">Nomor telepon</Label>
        <Input id="phone" type="tel" inputMode="tel" placeholder="081234567890" className="h-10 rounded-control" aria-invalid={!!errors.phone} {...register("phone")} />
        {errors.phone && <p role="alert" className="text-xs text-danger">{errors.phone.message}</p>}
      </div>
      <Button type="submit" disabled={isSubmitting || !isDirty} className="h-10 w-fit rounded-control bg-accent px-5 text-white hover:bg-accent-hover">
        {isSubmitting ? "Menyimpan..." : "Simpan Perubahan"}
      </Button>
    </form>
  );
}
