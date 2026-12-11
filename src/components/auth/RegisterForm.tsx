"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn } from "next-auth/react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  fullName: z.string().trim().min(2, "Nama minimal 2 karakter").max(80, "Nama maksimal 80 karakter"),
  email: z.string().trim().min(1, "Email wajib diisi").pipe(z.email("Format email tidak valid")),
  password: z.string().min(8, "Password minimal 8 karakter").max(100, "Password maksimal 100 karakter"),
});
type Values = z.infer<typeof schema>;

export function RegisterForm({ callbackUrl }: { callbackUrl: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(v: Values) {
    setError(null);
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.code === "EMAIL_TAKEN") setFieldError("email", { message: "Email sudah terdaftar" });
      else setError(json?.message ?? "Pendaftaran gagal, coba lagi");
      return;
    }
    const login = await signIn("credentials", { email: v.email, password: v.password, redirect: false });
    if (!login || login.error) {
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }
    router.push(callbackUrl);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fullName">Nama lengkap</Label>
        <Input id="fullName" autoComplete="name" className="h-10 rounded-control" aria-invalid={!!errors.fullName} {...register("fullName")} />
        {errors.fullName && <p role="alert" className="text-xs text-danger">{errors.fullName.message}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" className="h-10 rounded-control" aria-invalid={!!errors.email} {...register("email")} />
        {errors.email && <p role="alert" className="text-xs text-danger">{errors.email.message}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" type="password" autoComplete="new-password" className="h-10 rounded-control" aria-invalid={!!errors.password} {...register("password")} />
        {errors.password && <p role="alert" className="text-xs text-danger">{errors.password.message}</p>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button type="submit" disabled={isSubmitting} className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover">
        {isSubmitting ? "Memproses..." : "Daftar"}
      </Button>
    </form>
  );
}
