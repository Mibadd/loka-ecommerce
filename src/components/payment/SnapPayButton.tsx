"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { Button } from "@/components/ui/button";

declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        opts?: {
          onSuccess?: () => void;
          onPending?: () => void;
          onError?: () => void;
          onClose?: () => void;
        },
      ) => void;
    };
  }
}

/** Sandbox only: loads Midtrans snap.js, opens the popup once automatically, "Bayar" re-opens it. */
export function SnapPayButton({ snapToken, onFinished }: { snapToken: string; onFinished: () => void }) {
  const [ready, setReady] = useState(false);
  const autoOpened = useRef(false);

  function open() {
    window.snap?.pay(snapToken, { onSuccess: onFinished, onPending: onFinished, onError: onFinished });
  }

  useEffect(() => {
    if (window.snap) setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !autoOpened.current) {
      autoOpened.current = true;
      window.snap?.pay(snapToken, { onSuccess: onFinished, onPending: onFinished, onError: onFinished });
    }
    // onFinished identity changes each render; only the first ready transition should open the popup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, snapToken]);

  return (
    <>
      <Script
        src={process.env.NEXT_PUBLIC_MIDTRANS_SNAP_URL ?? "https://app.sandbox.midtrans.com/snap/snap.js"}
        data-client-key={process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY}
        strategy="afterInteractive"
        onReady={() => setReady(true)}
      />
      <Button
        onClick={open}
        disabled={!ready}
        className="h-11 w-full rounded-control bg-accent text-sm font-semibold text-white hover:bg-accent-hover"
      >
        {ready ? "Bayar" : "Memuat pembayaran..."}
      </Button>
    </>
  );
}
