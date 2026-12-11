"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import type { Address } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddressForm } from "@/components/account/AddressForm";

export function AddressPicker({
  addresses,
  selected,
  onSelect,
  onCreated,
}: {
  addresses: Address[];
  selected: Address | null;
  onSelect: (a: Address) => void;
  onCreated: (a: Address) => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const openDialog = (add: boolean) => {
    setAdding(add);
    setOpen(true);
  };

  return (
    <section aria-label="Alamat pengiriman" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Alamat Pengiriman</h2>
        {selected && (
          <Button variant="outline" size="sm" className="rounded-control" onClick={() => openDialog(false)}>
            Ganti
          </Button>
        )}
      </div>
      {selected ? (
        <div className="flex gap-3 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />
          <div>
            <p className="font-medium">
              {selected.recipientName} <span className="font-normal text-ink-2">&middot; {selected.phone}</span>
            </p>
            <p className="text-ink-2">
              {selected.fullAddress}, {selected.district}, {selected.city}, {selected.province} {selected.postalCode}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 text-sm">
          <p className="text-ink-2">Belum ada alamat pengiriman. Tambahkan alamat agar pilihan kurir muncul.</p>
          <Button onClick={() => openDialog(true)} className="h-10 rounded-control bg-accent px-4 text-white hover:bg-accent-hover">
            Tambah Alamat
          </Button>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{adding ? "Tambah Alamat Baru" : "Pilih Alamat"}</DialogTitle>
            <DialogDescription>
              {adding ? "Isi alamat pengiriman." : "Pilih alamat tujuan pengiriman pesanan ini."}
            </DialogDescription>
          </DialogHeader>
          {adding ? (
            <AddressForm
              onCancel={addresses.length > 0 ? () => setAdding(false) : () => setOpen(false)}
              onSaved={(a) => {
                onCreated(a);
                setOpen(false);
              }}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {addresses.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    onSelect(a);
                    setOpen(false);
                  }}
                  aria-pressed={selected?.id === a.id}
                  className={`rounded-control border p-3 text-left text-sm focus-visible:ring-2 focus-visible:ring-accent ${
                    selected?.id === a.id ? "border-accent bg-muted" : "border-border hover:bg-muted"
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {a.label}
                    {a.isDefault && <span className="rounded-pill bg-accent px-2 py-0.5 text-[10px] text-white">Utama</span>}
                  </span>
                  <span className="block text-ink-2">
                    {a.recipientName}, {a.fullAddress}, {a.city}, {a.province} {a.postalCode}
                  </span>
                </button>
              ))}
              <Button variant="outline" className="h-10 rounded-control" onClick={() => setAdding(true)}>
                Tambah alamat baru
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
