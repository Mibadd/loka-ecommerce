"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type RejectReason = "OUT_OF_STOCK" | "STORE_CLOSED" | "OTHER";
const REASONS: { value: RejectReason; label: string }[] = [
  { value: "OUT_OF_STOCK", label: "Stok habis" },
  { value: "STORE_CLOSED", label: "Toko tutup sementara" },
  { value: "OTHER", label: "Lainnya" },
];

const primary = "bg-accent text-white hover:bg-accent-hover";

export function SellerOrderActions({ orderId, canAccept, canShip }: { orderId: string; canAccept: boolean; canShip: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [reason, setReason] = useState<RejectReason>("OUT_OF_STOCK");
  const [note, setNote] = useState("");
  const [resi, setResi] = useState("");

  /** Shared request wrapper: returns true on success. A 409 means the state moved on, so reload. */
  async function call(path: string, body: unknown, success: string): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch(`/api/seller/orders/${orderId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.message ?? "Gagal memproses pesanan");
        if (res.status === 409) router.refresh();
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!canAccept && !canShip) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {canAccept && (
        <>
          <Button disabled={busy} className={`h-10 px-4 ${primary}`} onClick={() => call("accept", {}, "Pesanan diterima")}>
            Terima Pesanan
          </Button>
          <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
            <DialogTrigger render={<Button variant="outline" disabled={busy} className="h-10 px-4" />}>Tolak</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Tolak pesanan</DialogTitle>
                <DialogDescription>Pembeli akan menerima pengembalian dana penuh.</DialogDescription>
              </DialogHeader>
              <RadioGroup value={reason} onValueChange={(v) => setReason(v as RejectReason)} aria-label="Alasan penolakan">
                {REASONS.map((r) => (
                  <Label key={r.value} className="flex items-center gap-2 text-sm">
                    <RadioGroupItem value={r.value} />
                    {r.label}
                  </Label>
                ))}
              </RadioGroup>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reject-note">Catatan (opsional)</Label>
                <Textarea id="reject-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
              </div>
              <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={() => setRejectOpen(false)}>
                  Batal
                </Button>
                <Button
                  disabled={busy}
                  className="bg-danger text-white hover:bg-danger/90"
                  onClick={async () => {
                    const ok = await call("reject", { reason, ...(note.trim() ? { note: note.trim() } : {}) }, "Pesanan ditolak");
                    if (ok) setRejectOpen(false);
                  }}
                >
                  {busy ? "Memproses..." : "Tolak Pesanan"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
      {canShip && (
        <Dialog open={shipOpen} onOpenChange={setShipOpen}>
          <DialogTrigger render={<Button disabled={busy} className={`h-10 px-4 ${primary}`} />}>Kirim Pesanan</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Kirim pesanan</DialogTitle>
              <DialogDescription>Masukkan nomor resi, atau minta kurir simulasi menjemput paket.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ship-resi">Nomor resi</Label>
              <Input
                id="ship-resi"
                value={resi}
                maxLength={30}
                placeholder="Contoh: JNE1234567890"
                onChange={(e) => setResi(e.target.value.trim())}
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (await call("ship", { simulatePickup: true }, "Pesanan dikirim")) setShipOpen(false);
                }}
              >
                Simulasi Pickup Kurir
              </Button>
              <Button
                disabled={busy || resi.length === 0}
                className={primary}
                onClick={async () => {
                  if (await call("ship", { trackingNumber: resi }, "Pesanan dikirim")) setShipOpen(false);
                }}
              >
                {busy ? "Memproses..." : "Kirim dengan Resi"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
