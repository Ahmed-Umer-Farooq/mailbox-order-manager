"use client";

// src/components/orders/order-table.tsx — the customer's order list with its page header and the
// loading, empty, error and data states (docs/UI_UX.md §9, §10).
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RelativeTime } from "@/components/ui/audit-timeline";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorAlert } from "@/components/ui/error-alert";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { PROVIDER_LABELS, StatusBadge } from "@/components/ui/status-badge";
import type { OrderPageDto, OrderSummaryDto } from "@/domain/types";
import { apiFetch, toMessage } from "./api";

const COLUMNS: ReadonlyArray<Column<OrderSummaryDto>> = [
  { id: "domain", header: "Domain", wrap: true, cell: (order) => order.domain },
  { id: "provider", header: "Provider", cell: (order) => PROVIDER_LABELS[order.provider] },
  {
    id: "mailboxes",
    header: "Mailboxes",
    cell: (order) => `${order.activeMailboxCount} of ${order.mailboxCount} active`,
  },
  { id: "status", header: "Status", cell: (order) => <StatusBadge status={order.status} /> },
  { id: "created", header: "Created", cell: (order) => <RelativeTime iso={order.createdAt} /> },
];

const createAction = (
  <ButtonLink href="/orders/new" variant="primary" icon={<Plus />}>
    Create order
  </ButtonLink>
);

export function CustomerOrders(): React.JSX.Element {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  // The last page that arrived stays on screen while another loads, so focus stays on the pager.
  const [result, setResult] = useState<OrderPageDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pager = useRef<HTMLDivElement>(null);
  const paged = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<OrderPageDto>(`/api/orders?page=${page}`, { signal: controller.signal }).then(
      (next) => {
        if (controller.signal.aborted) return;
        setResult(next);
        setError(null);
      },
      (caught: unknown) => {
        if (!controller.signal.aborted) setError(toMessage(caught));
      },
    );
    return () => controller.abort();
  }, [page, attempt]);

  // On the first or last page the pressed button becomes disabled; keep focus on the pager.
  useEffect(() => {
    if (!paged.current) return;
    paged.current = false;
    const active = document.activeElement;
    const lost = active === document.body || (pager.current?.contains(active) && active?.matches(":disabled"));
    if (lost) pager.current?.focus();
  }, [result]);

  function reload(): void {
    setError(null);
    setAttempt((current) => current + 1);
  }

  function goToPage(next: number): void {
    paged.current = true;
    setPage(next);
    reload();
  }

  // The empty state carries the Create button, so the header drops it: one amber button.
  const isEmpty = result?.total === 0;
  const loadingPage = result !== null && result.page !== page && !error;

  return (
    <>
      <PageHeader
        title="Your orders"
        description="Track mailbox orders and their progress."
        action={isEmpty ? undefined : createAction}
      />
      <div className="flex flex-col gap-4">
        {error && (
          <Card>
            <ErrorAlert message={error} onRetry={reload} />
          </Card>
        )}
        {!result && !error && <TableSkeleton />}
        {result &&
          (isEmpty ? (
            <EmptyState
              title="No orders yet"
              description="Create your first order to get pre-warmed mailboxes."
              action={createAction}
            />
          ) : (
            <>
              <div aria-busy={loadingPage} className={loadingPage ? "opacity-50" : undefined}>
                <DataTable
                  label="Orders"
                  columns={COLUMNS}
                  rows={result.items}
                  getRowKey={(order) => order.id}
                  getRowHref={(order) => `/orders/${order.id}`}
                  getRowLabel={(order) => `View order ${order.domain}`}
                />
              </div>
              {result.total > result.pageSize && (
                <div ref={pager} tabIndex={-1}>
                  <Pagination
                    page={result.page}
                    pageSize={result.pageSize}
                    total={result.total}
                    onPageChange={goToPage}
                  />
                </div>
              )}
            </>
          ))}
      </div>
    </>
  );
}
