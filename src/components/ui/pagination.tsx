"use client";

// src/components/ui/pagination.tsx — "Showing 21–40 of 132" with Previous / Next (docs/UI_UX.md §6).
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./button";

export interface PaginationProps {
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** Renders nothing when there are no results. */
export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps): React.JSX.Element | null {
  if (total === 0) return null;
  const lastPage = Math.ceil(total / pageSize);
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-4">
      <p className="text-sm tabular-nums text-ink-muted">
        {first > total ? `Nothing on this page. ${total} in total.` : `Showing ${first}–${last} of ${total}`}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          icon={<ChevronLeft />}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.min(page - 1, lastPage))}
        >
          Previous
        </Button>
        <Button
          variant="ghost"
          iconRight={<ChevronRight />}
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
