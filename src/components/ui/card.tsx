// src/components/ui/card.tsx — docs/UI_UX.md §4 and §6. Never nest one card in another.
import type { ReactNode } from "react";

export interface CardProps {
  /** Rendered as an h3 in the header row. */
  title?: string;
  /** Badge or action on the right of the header row. */
  action?: ReactNode;
  /** Footer row, actions right-aligned. */
  footer?: ReactNode;
  children: ReactNode;
  /** Layout only (width, margin). */
  className?: string;
}

export function Card({ title, action, footer, children, className = "" }: CardProps): React.JSX.Element {
  return (
    <div
      className={`flex h-full flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card md:p-6 ${className}`}
    >
      {(title || action) && (
        <div className="flex items-center justify-between gap-4">
          {title && <h3 className="text-h3">{title}</h3>}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      {children}
      {footer && <div className="mt-auto flex flex-wrap items-center justify-end gap-2">{footer}</div>}
    </div>
  );
}
