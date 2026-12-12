// src/components/ui/skeleton.tsx — loading placeholders the size of the final content (docs/UI_UX.md §10).
// Static on purpose: §7 allows no looping animation besides the spinner.

const CARD = "rounded-card border border-line bg-surface p-5 shadow-card md:p-6";

export function Skeleton({ className = "" }: { className?: string }): React.JSX.Element {
  return <div aria-hidden="true" className={`rounded-control bg-line ${className}`} />;
}

/** Same outline as DataTable: 40px header and 56px rows; stacked cards under 768px. */
export function TableSkeleton({ rows = 5 }: { rows?: number }): React.JSX.Element {
  return (
    <div
      role="status"
      className="flex flex-col gap-4 md:gap-0 md:overflow-hidden md:rounded-card md:border md:border-line md:bg-surface"
    >
      <span className="sr-only">Loading</span>
      <div className="hidden h-10 bg-surface-muted md:block" />
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="flex h-40 items-center rounded-card border border-line bg-surface px-4 md:h-14 md:rounded-none md:border-x-0 md:border-b-0"
        >
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}

/** Same size as a StatCard. Put four in a StatGrid. */
export function StatCardSkeleton(): React.JSX.Element {
  return (
    <div className={`flex h-full min-h-28 flex-col justify-between gap-1 ${CARD}`}>
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-6 w-32" />
    </div>
  );
}

/** A card with placeholder lines, for forms and the audit log. */
export function CardSkeleton({ lines = 3 }: { lines?: number }): React.JSX.Element {
  return (
    <div role="status" className={`flex flex-col gap-4 ${CARD}`}>
      <span className="sr-only">Loading</span>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  );
}
