"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";

export function GoogleButton({ callbackUrl }: { callbackUrl: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => signIn("google", { callbackUrl })}
      className="h-10 w-full rounded-control"
    >
      Lanjutkan dengan Google
    </Button>
  );
}
