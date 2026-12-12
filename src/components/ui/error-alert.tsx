"use client";

// src/components/ui/error-alert.tsx — docs/UI_UX.md §9 and §10.
import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export interface ErrorAlertProps {
  /** What happened and what to do, usually the API's error.message. */
  message: string;
  /** Shows a secondary "Try again" button. */
  onRetry?: () => void;
  /** Spinner on "Try again" while reloading. */
  retrying?: boolean;
  /** Another action, such as the admin's order Retry. */
  action?: ReactNode;
}

export function ErrorAlert({ message, onRetry, retrying, action }: ErrorAlertProps): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-control bg-failed-bg p-4 text-failed-fg">
      <div role="alert" className="flex min-w-0 items-start gap-2 text-sm">
        <AlertTriangle aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
        <p className="wrap-anywhere">{message}</p>
      </div>
      {(onRetry || action) && (
        <div className="flex items-center gap-2">
          {onRetry && (
            <Button loading={retrying} onClick={onRetry}>
              Try again
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
