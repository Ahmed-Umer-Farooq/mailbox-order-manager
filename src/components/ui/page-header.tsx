// src/components/ui/page-header.tsx — the one header block every page uses (docs/UI_UX.md §3).
import type { ReactNode } from "react";

export interface PageHeaderProps {
  /** The page's only h1. */
  title: string;
  description: ReactNode;
  /** The page's main action, on the right. */
  action?: ReactNode;
}

export function PageHeader({ title, description, action }: PageHeaderProps): React.JSX.Element {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-h1 wrap-anywhere">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">{description}</div>
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </header>
  );
}
