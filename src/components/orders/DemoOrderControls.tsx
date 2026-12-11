"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OrderStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";

/** Rendered by the server only when demo mode is on. */
export function DemoOrderControls({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const showCourier = status === "SHIPPED";
  const showSkip = status === "PAID" || status === "DELIVERED";
  if (!showCourier && !showSkip) return null;

  async function run(step: "courier" | "skip48h") {
    setBusy(true);
    try {
      const res = await fetch("/api/demo/advance-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, step }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.message ?? "Gagal mempercepat pesanan");
        if (res.status === 409) router.refresh();
        return;
      }
      toast.success("Pesanan dipercepat");
      router.refresh();
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Mode demo" className="flex flex-col gap-2 rounded-card border border-dashed border-warning bg-warning/10 p-4">
      <h2 className="text-sm font-semibold">Mode demo</h2>
      <p className="text-xs text-ink-2">Percepat waktu pesanan ini untuk keperluan demonstrasi.</p>
      <div className="flex flex-wrap gap-2">
        {showCourier && (
          <Button variant="outline" disabled={busy} onClick={() => run("courier")}>
            Percepat kurir
          </Button>
        )}
        {showSkip && (
          <Button variant="outline" disabled={busy} onClick={() => run("skip48h")}>
            Lewati 48 jam
          </Button>
        )}
      </div>
    </section>
  );
}
