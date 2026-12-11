"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/money";
// Mirrors MIN_WITHDRAWAL in @/lib/wallet (that module imports prisma, so it cannot load in the browser).
const MIN_WITHDRAWAL = 50_000;

export function WithdrawDialog({ available, disabled }: { available: number; disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState("");
  const amount = Number(value);
  const valid = Number.isInteger(amount) && amount >= MIN_WITHDRAWAL && amount <= available;

  async function submit() {
    setBusy(true);
    try {
      const res = await fetch("/api/seller/wallet/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.message ?? "Gagal menarik dana");
        return;
      }
      toast.success("Penarikan berhasil (simulasi)");
      setOpen(false);
      setValue("");
      router.refresh();
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button disabled={disabled} className="h-10 bg-accent px-4 text-white hover:bg-accent-hover" />}>Tarik Dana</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tarik Dana</DialogTitle>
          <DialogDescription>
            Saldo tersedia <span className="font-mono tabular-nums">{formatRupiah(available)}</span>. Minimal Rp50.000
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="withdraw-amount">Jumlah penarikan (Rp)</Label>
          <Input
            id="withdraw-amount"
            inputMode="numeric"
            value={value}
            placeholder="50000"
            onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 12))}
          />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setValue(String(available))}>
              Semua saldo
            </Button>
          </div>
          {value !== "" && !valid && (
            <p role="alert" className="text-xs text-danger">
              {amount < MIN_WITHDRAWAL ? "Minimal Rp50.000" : "Saldo tidak cukup"}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button disabled={busy || !valid} className="bg-accent text-white hover:bg-accent-hover" onClick={submit}>
            {busy ? "Memproses..." : "Tarik Dana"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
