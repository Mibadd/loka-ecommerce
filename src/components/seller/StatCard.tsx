import Link from "next/link";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  href,
  mono = false,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
  mono?: boolean;
  tone?: "warning";
}) {
  const body = (
    <>
      <span className="text-xs text-ink-2">{label}</span>
      <span className={cn("text-xl font-semibold", mono && "font-mono tabular-nums", tone === "warning" && "text-warning")}>{value}</span>
      {hint && <span className="text-xs text-ink-2">{hint}</span>}
    </>
  );
  const cls = "flex flex-col gap-1 rounded-card border border-border bg-surface p-4";
  return href ? (
    <Link href={href} className={cn(cls, "hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-accent")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
