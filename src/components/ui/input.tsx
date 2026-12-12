"use client";

// src/components/ui/input.tsx — labelled text input with helper and error (docs/UI_UX.md §6, §12).
import { AlertTriangle } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";

export type InputProps = ComponentProps<"input"> & {
  label: string;
  helperText?: string;
  /** Replaces the helper text and is announced. */
  error?: string;
  /** A lucide icon element shown inside, on the left. */
  icon?: ReactNode;
};

export function Input({ label, helperText, error, icon, id, className = "", ...rest }: InputProps): React.JSX.Element {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        {icon && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-muted [&>svg]:size-5 [&>svg]:[stroke-width:1.75]"
          >
            {icon}
          </span>
        )}
        <input
          {...rest}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`h-10 w-full rounded-control border bg-surface pr-3 text-body text-ink transition-[border-color] duration-150 ease-out placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-50 ${icon ? "pl-12" : "pl-3"} ${error ? "border-danger" : "border-line-strong"}`}
        />
      </div>
      {error ? (
        <p id={messageId} role="alert" className="flex items-center gap-1 text-xs text-danger">
          <AlertTriangle aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
          {error}
        </p>
      ) : (
        helperText && (
          <p id={messageId} className="text-xs text-ink-muted">
            {helperText}
          </p>
        )
      )}
    </div>
  );
}
