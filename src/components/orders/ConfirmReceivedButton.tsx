"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ConfirmReceivedButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/confirm`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.message ?? "Gagal mengonfirmasi pesanan");
        if (res.status === 409) router.refresh();
        return;
      }
      toast.success("Pesanan selesai. Terima kasih sudah berbelanja!");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="h-11 rounded-control bg-accent px-4 font-semibold text-white hover:bg-accent-hover" />}>
        Pesanan Diterima
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Konfirmasi pesanan diterima?</DialogTitle>
          <DialogDescription>
            Pastikan paket sudah kamu terima dan sesuai. Dana akan diteruskan ke penjual setelah kamu konfirmasi.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button disabled={busy} onClick={confirm} className="bg-accent text-white hover:bg-accent-hover">
            {busy ? "Memproses..." : "Ya, Pesanan Diterima"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
