import Image from "next/image";
import Link from "next/link";

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" aria-label="LOKA - Beranda" className={`inline-flex items-center rounded-control focus-visible:ring-2 focus-visible:ring-accent ${className ?? ""}`}>
      <Image src="/assets/brand/loka-logo.svg" alt="LOKA" width={88} height={28} className="h-7 w-auto" priority />
    </Link>
  );
}
