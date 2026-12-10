import Image from "next/image";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-border bg-surface pb-24 md:pb-0">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-10 md:flex-row md:items-center md:justify-between md:px-6">
        <div className="flex flex-col gap-2">
          <Image src="/assets/brand/loka-logo.svg" alt="LOKA" width={88} height={28} className="h-7 w-auto" />
          <p className="text-sm text-ink-2">Belanja Kurasi, Gaya Minimalis.</p>
        </div>
        <p className="text-sm text-ink-2">&copy; 2026 LOKA</p>
      </div>
    </footer>
  );
}
