import type { StoreTier } from "@prisma/client";

export function TierBadge({ tier }: { tier: StoreTier }) {
  if (tier === "REGULAR") return null;
  const official = tier === "OFFICIAL_STORE";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-pill px-2 py-0.5 text-[11px] font-semibold ${
        official ? "bg-accent text-white" : "border border-accent text-accent"
      }`}
    >
      {official ? "Official Store" : "Power Merchant"}
    </span>
  );
}
