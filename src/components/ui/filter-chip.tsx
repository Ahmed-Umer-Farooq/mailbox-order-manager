"use client";

// src/components/ui/filter-chip.tsx — a toggle for filtering only (docs/UI_UX.md §6).
import { Check } from "lucide-react";
import type { ReactNode } from "react";

export interface FilterChipProps {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function FilterChip({ selected, onClick, children }: FilterChipProps): React.JSX.Element {
  const state = selected
    ? "border-brand-700 bg-brand-700 text-white"
    : "border-line-strong bg-surface text-ink hover:border-brand-700";
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1 rounded-pill border px-3 text-sm transition-[background-color,color,border-color] duration-150 ease-out ${state}`}
    >
      {selected && <Check aria-hidden="true" strokeWidth={1.75} className="size-4" />}
      {children}
    </button>
  );
}
