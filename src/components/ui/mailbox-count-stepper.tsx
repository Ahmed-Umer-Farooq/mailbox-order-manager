"use client";

// src/components/ui/mailbox-count-stepper.tsx — number input with − / + buttons (docs/UI_UX.md §6).
// The − and + are text, not icons: §5 reserves the Plus icon for "Create order".
import { AlertTriangle } from "lucide-react";
import { useId } from "react";
import { Button } from "./button";

const MIN = 1;
const MAX = 50;

export interface MailboxCountStepperProps {
  /** NaN means the field is empty. */
  value: number;
  /** Receives what was typed (possibly NaN or out of range); it is clamped when the field loses focus. */
  onChange: (value: number) => void;
  error?: string;
  disabled?: boolean;
}

function clamp(value: number): number {
  return Math.min(MAX, Math.max(MIN, Math.trunc(value) || MIN));
}

export function MailboxCountStepper({
  value,
  onChange,
  error,
  disabled = false,
}: MailboxCountStepperProps): React.JSX.Element {
  const id = useId();
  const messageId = `${id}-message`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        Mailboxes
      </label>
      <div className="flex items-center gap-2">
        <Button
          aria-label="Decrease mailbox count"
          className="w-10 px-0!"
          disabled={disabled || value <= MIN}
          onClick={() => onChange(clamp(value - 1))}
        >
          −
        </Button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          required
          min={MIN}
          max={MAX}
          step={1}
          disabled={disabled}
          value={Number.isNaN(value) ? "" : value}
          onChange={(event) => onChange(event.target.valueAsNumber)}
          onBlur={() => onChange(clamp(value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          className={`h-10 w-24 rounded-control border bg-surface px-3 text-center text-body tabular-nums disabled:cursor-not-allowed disabled:opacity-50 ${error ? "border-danger" : "border-line-strong"}`}
        />
        <Button
          aria-label="Increase mailbox count"
          className="w-10 px-0!"
          disabled={disabled || value >= MAX}
          onClick={() => onChange(Number.isNaN(value) ? MIN : clamp(value + 1))}
        >
          +
        </Button>
      </div>
      {error ? (
        <p id={messageId} role="alert" className="flex items-center gap-1 text-xs text-danger">
          <AlertTriangle aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
          {error}
        </p>
      ) : (
        <p id={messageId} className="text-xs text-ink-muted">
          {MIN} to {MAX} mailboxes
        </p>
      )}
    </div>
  );
}
