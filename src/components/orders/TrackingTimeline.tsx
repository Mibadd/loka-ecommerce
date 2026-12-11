import type { TrackingEvent } from "@/lib/tracking";
import { formatWib } from "@/lib/datetime";

/** Events are expected newest first (see visibleEvents). */
export function TrackingTimeline({
  trackingNumber,
  courierName,
  events,
}: {
  trackingNumber: string;
  courierName: string;
  events: TrackingEvent[];
}) {
  return (
    <section aria-label="Lacak pengiriman" className="rounded-card border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">Lacak Pengiriman</h2>
      <p className="mt-1 text-sm text-ink-2">
        {courierName} &middot; Resi <span className="font-mono tabular-nums text-ink">{trackingNumber}</span>
      </p>
      {events.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">Belum ada pembaruan pengiriman.</p>
      ) : (
        <ol className="relative mt-4 flex flex-col gap-4 border-l border-border pl-5">
          {events.map((e, idx) => (
            <li key={`${idx}-${e.at}-${e.status}`} className="relative text-sm">
              <span
                aria-hidden
                className={`absolute -left-[1.6rem] top-1 size-2.5 rounded-full ${idx === 0 ? "bg-accent" : "bg-border"}`}
              />
              <p className={idx === 0 ? "font-semibold" : "text-ink-2"}>{e.description}</p>
              <p className="text-xs text-ink-2">{formatWib(e.at)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
