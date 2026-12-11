import Link from "next/link";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-6">
      <div className="flex flex-col gap-1 text-center">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-ink-2">{subtitle}</p>
      </div>
      <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">{children}</div>
      <p className="text-center text-sm text-ink-2">{footer}</p>
    </div>
  );
}

export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-medium text-accent hover:underline">
      {children}
    </Link>
  );
}
