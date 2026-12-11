"use client";

import { signOut } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";

export function SignOutButton({ className, children = "Keluar" }: { className?: string; children?: React.ReactNode }) {
  const qc = useQueryClient();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        qc.clear();
        await signOut({ callbackUrl: "/" });
      }}
    >
      {children}
    </button>
  );
}
