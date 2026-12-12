// src/components/ui/stat-card.tsx — the order detail summary row (docs/UI_UX.md §6).
import type { ReactNode } from "react";

const FRAME =
  "flex h-full min-h-28 flex-col justify-between gap-1 rounded-card border border-line bg-surface p-5 shadow-card md:p-6";

export interface StatCardProps {
  /** A lucide icon element. */
  icon: ReactNode;
  label: string;
  value: ReactNode;
}

export function StatCard({ icon, label, value }: StatCardProps): React.JSX.Element {
  return (
    <div className={FRAME}>
      <div className="flex items-center gap-2 text-xs text-ink-muted">
        <span aria-hidden="true" className="inline-flex text-brand-700 [&>svg]:size-5 [&>svg]:[stroke-width:1.75]">
          {icon}
        </span>
        {label}
      </div>
      <div className="text-h3 tabular-nums wrap-anywhere">{value}</div>
    </div>
  );
}

/** 4 columns desktop, 2 tablet, 1 mobile; equal heights. */
export function StatGrid({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-4">{children}</div>;
}
