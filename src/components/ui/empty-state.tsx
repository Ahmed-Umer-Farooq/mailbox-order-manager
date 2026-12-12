// src/components/ui/empty-state.tsx — docs/UI_UX.md §10.
import { PackageOpen } from "lucide-react";
import type { ReactNode } from "react";

export interface EmptyStateProps {
  /** For example "No orders yet". */
  title: string;
  /** One sentence. */
  description: string;
  /** The main action button, where the viewer has one. */
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps): React.JSX.Element {
  return (
    <div className="flex flex-col items-center gap-4 rounded-card border border-line bg-surface-muted px-6 py-12 text-center">
      <PackageOpen aria-hidden="true" strokeWidth={1.75} className="size-10 text-brand-700" />
      <div className="flex flex-col gap-1">
        <h3 className="text-h3">{title}</h3>
        <p className="text-sm text-ink-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}
