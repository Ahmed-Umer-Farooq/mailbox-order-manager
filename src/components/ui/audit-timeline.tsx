// src/components/ui/audit-timeline.tsx — the audit log, newest first (docs/UI_UX.md §6, §11).
// Also the shared date formats. No "use client": Server and Client Components can both use it.
import type { OrderEventDto } from "@/domain/types";
import { STATUS_LABELS, StatusBadge } from "./status-badge";

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "13 Dec 2026, 14:05", in the time zone of whoever renders it. */
export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

/** "just now", "3 min ago", "2 h ago", "5 days ago", then the date. */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return days === 1 ? "1 day ago" : `${days} days ago`;
  return formatDateTime(iso);
}

/** Relative time with the exact time in `title`. */
export function RelativeTime({ iso }: { iso: string }): React.JSX.Element {
  // The server and the browser differ in clock and time zone.
  return (
    <time dateTime={iso} title={formatDateTime(iso)} suppressHydrationWarning>
      {formatRelativeTime(iso)}
    </time>
  );
}

function actorText({ actorType, actor }: OrderEventDto): string {
  if (actorType === "CUSTOMER") return "Customer";
  return actorType === "ADMIN" ? `Admin ${actor}` : `Worker ${actor}`;
}

export interface AuditTimelineProps {
  /** Oldest first, as the API sends them. */
  events: ReadonlyArray<OrderEventDto>;
}

/** A plain list: put it inside a Card. */
export function AuditTimeline({ events }: AuditTimelineProps): React.JSX.Element {
  return (
    <ol className="flex flex-col divide-y divide-line">
      {[...events].reverse().map((event) => (
        <li key={event.id} className="flex flex-col items-start gap-1 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={event.toStatus} />
            <span className="text-sm">
              {event.fromStatus ? STATUS_LABELS[event.fromStatus] : "New"} → {STATUS_LABELS[event.toStatus]}
            </span>
          </div>
          {event.reason && <p className="text-sm text-ink-muted wrap-anywhere">{event.reason}</p>}
          <p className="text-xs text-ink-muted wrap-anywhere">
            {actorText(event)} · <RelativeTime iso={event.createdAt} />
          </p>
        </li>
      ))}
    </ol>
  );
}
