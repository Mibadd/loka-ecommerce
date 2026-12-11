"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { toast } from "sonner";
import type { Address } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddressForm } from "./AddressForm";

type Editing = { address?: Address } | null;

export function AddressesManager({ addresses }: { addresses: Address[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(url: string, method: string, body?: unknown, ok?: string) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        toast.error(json?.message ?? "Terjadi kesalahan, coba lagi");
        return;
      }
      if (ok) toast.success(ok);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          onClick={() => setEditing({})}
          className="h-10 rounded-control bg-accent px-4 text-white hover:bg-accent-hover"
        >
          Tambah Alamat
        </Button>
      </div>

      {addresses.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-border bg-surface px-6 py-12 text-center">
          <MapPin className="size-8 text-ink-2" aria-hidden />
          <p className="font-medium">Belum ada alamat</p>
          <p className="text-sm text-ink-2">Tambahkan alamat pengiriman untuk mulai checkout.</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{a.label}</span>
                {a.isDefault && (
                  <span className="rounded-pill bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">Utama</span>
                )}
              </div>
              <div className="text-sm">
                <p className="font-medium">
                  {a.recipientName} <span className="font-normal text-ink-2">&middot; {a.phone}</span>
                </p>
                <p className="text-ink-2">
                  {a.fullAddress}, {a.district}, {a.city}, {a.province} {a.postalCode}
                </p>
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button variant="outline" size="sm" className="rounded-control" onClick={() => setEditing({ address: a })}>
                  Ubah
                </Button>
                {!a.isDefault && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-control"
                    disabled={busy}
                    onClick={() => call(`/api/addresses/${a.id}`, "PATCH", { isDefault: true }, "Alamat utama diperbarui")}
                  >
                    Jadikan Utama
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-control text-danger"
                  disabled={busy}
                  onClick={() => setDeleting(a)}
                >
                  Hapus
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.address ? "Ubah Alamat" : "Tambah Alamat"}</DialogTitle>
            <DialogDescription>Alamat dipakai untuk menghitung ongkos kirim.</DialogDescription>
          </DialogHeader>
          {editing && (
            <AddressForm
              key={editing.address?.id ?? "new"}
              address={editing.address}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                toast.success("Alamat disimpan");
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus alamat?</DialogTitle>
            <DialogDescription>
              Alamat &ldquo;{deleting?.label}&rdquo; akan dihapus. Pesanan yang sudah dibuat tidak terpengaruh.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="rounded-control" onClick={() => setDeleting(null)}>
              Batal
            </Button>
            <Button
              className="rounded-control bg-danger text-white hover:bg-danger/90"
              disabled={busy}
              onClick={async () => {
                if (deleting) await call(`/api/addresses/${deleting.id}`, "DELETE", undefined, "Alamat dihapus");
                setDeleting(null);
              }}
            >
              Hapus
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
