"use client";

// src/components/orders/admin-filters.tsx — status and provider chips, one choice each (docs/UI_UX.md §6).
import { FilterChip } from "@/components/ui/filter-chip";
import { STATUS_LABELS } from "@/components/ui/status-badge";
import type { OrderStatus, Provider } from "@/generated/prisma/enums";

export interface AdminFilterValues {
  /** Undefined means "All". */
  status?: OrderStatus;
  provider?: Provider;
}

interface Option<Value> {
  label: string;
  value: Value | undefined;
}

const STATUS_OPTIONS: ReadonlyArray<Option<OrderStatus>> = [
  { label: "All", value: undefined },
  { label: STATUS_LABELS.PENDING, value: "PENDING" },
  { label: STATUS_LABELS.PROVISIONING, value: "PROVISIONING" },
  { label: STATUS_LABELS.ACTIVE, value: "ACTIVE" },
  { label: STATUS_LABELS.FAILED, value: "FAILED" },
];

const PROVIDER_OPTIONS: ReadonlyArray<Option<Provider>> = [
  { label: "All", value: undefined },
  { label: "Google", value: "google" },
  { label: "Microsoft", value: "microsoft" },
];

interface ChipGroupProps<Value> {
  label: string;
  options: ReadonlyArray<Option<Value>>;
  selected: Value | undefined;
  onSelect: (value: Value | undefined) => void;
}

function ChipGroup<Value extends string>({
  label,
  options,
  selected,
  onSelect,
}: ChipGroupProps<Value>): React.JSX.Element {
  return (
    <div role="group" aria-label={`Filter by ${label.toLowerCase()}`} className="flex flex-wrap items-center gap-2">
      <span aria-hidden="true" className="w-16 text-sm text-ink-muted">
        {label}
      </span>
      {options.map((option) => (
        <FilterChip key={option.label} selected={option.value === selected} onClick={() => onSelect(option.value)}>
          {option.label}
        </FilterChip>
      ))}
    </div>
  );
}

export interface AdminFiltersProps {
  value: AdminFilterValues;
  onChange: (value: AdminFilterValues) => void;
}

export function AdminFilters({ value, onChange }: AdminFiltersProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <ChipGroup
        label="Status"
        options={STATUS_OPTIONS}
        selected={value.status}
        onSelect={(status) => onChange({ ...value, status })}
      />
      <ChipGroup
        label="Provider"
        options={PROVIDER_OPTIONS}
        selected={value.provider}
        onSelect={(provider) => onChange({ ...value, provider })}
      />
    </div>
  );
}
