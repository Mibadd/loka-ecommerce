"use client";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button className="h-10 bg-accent px-4 text-white hover:bg-accent-hover" onClick={() => window.print()}>
      Cetak
    </Button>
  );
}
