"use client";

import Link from "next/link";

export function CheckoutButton({ count, onNavigate }: { count: number; onNavigate?: () => void }) {
  const base = "inline-flex h-11 w-full items-center justify-center rounded-control px-4 text-sm font-semibold";
  if (count <= 0) {
    return (
      <button type="button" disabled className={`${base} cursor-not-allowed bg-accent text-white opacity-50`}>
        Checkout (0)
      </button>
    );
  }
  return (
    <Link
      href="/checkout"
      onClick={onNavigate}
      className={`${base} bg-accent text-white hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2`}
    >
      Checkout ({count})
    </Link>
  );
}
