"use client";

import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Renders a placeholder on the server and first client render, then ticks every second (no hydration mismatch).
 * `prefix` is shown before the time; at zero the whole line becomes "Waktu pembayaran habis".
 */
export function Countdown({ to, className, prefix }: { to: string; className?: string; prefix?: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const target = new Date(to).getTime();
    const tick = () => setLeft(Math.max(0, Math.floor((target - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [to]);

  if (left === 0) {
    return (
      <span role="timer" aria-label="Sisa waktu pembayaran" className="font-semibold text-danger">
        Waktu pembayaran habis
      </span>
    );
  }
  const text =
    left === null ? "--:--:--" : `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
  return (
    <>
      {prefix}
      <span className={className} role="timer" aria-label="Sisa waktu pembayaran">
        <span className="font-mono tabular-nums" suppressHydrationWarning>
          {text}
        </span>
      </span>
    </>
  );
}
