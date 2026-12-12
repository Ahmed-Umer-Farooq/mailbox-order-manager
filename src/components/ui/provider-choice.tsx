"use client";

// src/components/ui/provider-choice.tsx — two selectable cards as a radio group (docs/UI_UX.md §6).
import { AlertTriangle, Check, Mail } from "lucide-react";
import { useId } from "react";
import type { Provider } from "@/generated/prisma/enums";
import { PROVIDER_LABELS } from "./status-badge";

const OPTIONS: ReadonlyArray<{ value: Provider; note: string }> = [
  { value: "google", note: "Gmail mailboxes on your domain." },
  { value: "microsoft", note: "Outlook mailboxes on your domain." },
];

export interface ProviderChoiceProps {
  /** null while nothing is chosen. */
  value: Provider | null;
  onChange: (value: Provider) => void;
  error?: string;
  disabled?: boolean;
}

export function ProviderChoice({ value, onChange, error, disabled = false }: ProviderChoiceProps): React.JSX.Element {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <fieldset disabled={disabled} aria-describedby={error ? errorId : undefined} className="disabled:opacity-50">
      <legend className="mb-1 text-sm font-medium">Provider</legend>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        {OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={`relative flex h-full cursor-pointer gap-3 rounded-card border bg-surface p-4 pr-12 transition-[border-color,box-shadow] duration-150 ease-out hover:border-brand-700 hover:shadow-hover has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-700 ${
                selected
                  ? "border-brand-700 after:pointer-events-none after:absolute after:-inset-px after:rounded-card after:border-2 after:border-brand-700"
                  : "border-line-strong"
              }`}
            >
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={selected}
                required
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <Mail aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0 text-brand-700" />
              <span className="flex flex-col gap-1">
                <span className="text-sm font-medium">{PROVIDER_LABELS[option.value]}</span>
                <span className="text-xs text-ink-muted">{option.note}</span>
              </span>
              {selected && (
                <Check aria-hidden="true" strokeWidth={1.75} className="absolute right-4 top-4 size-5 text-brand-700" />
              )}
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1 flex items-center gap-1 text-xs text-danger">
          <AlertTriangle aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
          {error}
        </p>
      )}
    </fieldset>
  );
}
