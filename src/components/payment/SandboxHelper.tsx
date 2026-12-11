"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Dev-only controls; the parent renders this only outside production and the API 404s in production. */
export function SandboxHelper({ paymentId, onDone }: { paymentId: string; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  async function simulate(outcome: "settlement" | "expire") {
    setBusy(outcome);
    try {
      const res = await fetch("/api/dev/simulate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, outcome }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        toast.error(json?.message ?? "Simulasi gagal");
        return;
      }
      onDone();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Alat uji pembayaran" className="flex flex-col gap-3 rounded-card border border-dashed border-border bg-muted p-4">
      <h2 className="text-sm font-semibold">Alat uji (hanya development)</h2>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          disabled={busy !== null}
          onClick={() => simulate("settlement")}
          className="h-10 shrink-0 sm:flex-1 rounded-control bg-success text-white hover:bg-success/90"
        >
          Simulasikan Bayar Sukses
        </Button>
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() => simulate("expire")}
          className="h-10 shrink-0 sm:flex-1 rounded-control"
        >
          Simulasikan Expired
        </Button>
      </div>
    </section>
  );
}
