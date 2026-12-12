"use client";

// src/components/orders/admin-orders.tsx — the admin list: filters, table, retry, pages (docs/UI_UX.md §9, §10).
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RelativeTime } from "@/components/ui/audit-timeline";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorAlert } from "@/components/ui/error-alert";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { PROVIDER_LABELS, StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import type { OrderDetailDto, OrderPageDto, OrderSummaryDto } from "@/domain/types";
import { AdminFilters, type AdminFilterValues } from "./admin-filters";
import { apiFetch, toMessage } from "./api";

const POLL_MS = 3000;

type Query = AdminFilterValues & { page: number };

/** The last finished request: its query and error, and the newest rows loaded for these filters. */
interface Result {
  query: Query;
  data?: OrderPageDto;
  error?: string;
}

const COLUMNS: ReadonlyArray<Column<OrderSummaryDto>> = [
  { id: "customer", header: "Customer", cell: (order) => order.customerEmail, wrap: true },
  { id: "domain", header: "Domain", cell: (order) => order.domain, wrap: true },
  { id: "provider", header: "Provider", cell: (order) => PROVIDER_LABELS[order.provider] },
  {
    id: "mailboxes",
    header: "Mailboxes",
    cell: (order) => `${order.activeMailboxCount} of ${order.mailboxCount} active`,
  },
  { id: "status", header: "Status", cell: (order) => <StatusBadge status={order.status} /> },
  { id: "created", header: "Created", cell: (order) => <RelativeTime iso={order.createdAt} /> },
];

function ordersUrl({ status, provider, page }: Query): string {
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set("status", status);
  if (provider) params.set("provider", provider);
  return `/api/orders?${params.toString()}`;
}

function sameFilters(a: Query, b: Query): boolean {
  return a.status === b.status && a.provider === b.provider;
}

export function AdminOrders(): React.JSX.Element {
  const toast = useToast();
  const [query, setQuery] = useState<Query>({ page: 1 });
  /** Bumped to reload the same query. */
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [retryingIds, setRetryingIds] = useState<ReadonlySet<string>>(new Set());

  /** Stays mounted, so it can take the focus when the focused control goes away. */
  const listRef = useRef<HTMLDivElement>(null);
  /** Set when the user asks for other rows, until they are on screen. */
  const checkFocus = useRef(false);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  useEffect(() => {
    // Aborting on a new query or reload means a slow, older response is never shown.
    const controller = new AbortController();

    function fail(message: string): void {
      // A failed page change or reload keeps the rows already on screen.
      setResult((current) => ({
        query,
        data: current && sameFilters(current.query, query) ? current.data : undefined,
        error: message,
      }));
    }

    async function load(): Promise<void> {
      try {
        const data = await apiFetch<OrderPageDto>(ordersUrl(query), { signal: controller.signal });
        if (controller.signal.aborted) return;
        // The last row of the last page can leave the filter after a retry: step back.
        if (data.items.length === 0 && data.total > 0 && query.page > 1) {
          setQuery({ ...query, page: Math.ceil(data.total / data.pageSize) });
          return;
        }
        setResult({ query, data });
      } catch (error) {
        if (!controller.signal.aborted) fail(toMessage(error));
      }
    }

    void load();
    return () => controller.abort();
  }, [query, version]);

  const current = result?.query === query ? result : null;
  // The previous page stays mounted while the next one loads, so the focus stays on Previous/Next.
  const data = result && sameFilters(result.query, query) ? result.data : undefined;

  // Keep rows that the worker is still changing up to date.
  useEffect(() => {
    if (result?.query !== query) return;
    const working = result.data?.items.some((o) => o.status === "PENDING" || o.status === "PROVISIONING");
    if (!working) return;
    const timer = setTimeout(reload, POLL_MS);
    return () => clearTimeout(timer);
  }, [result, query, reload]);

  // On the first or last page the button just used is now disabled and cannot keep the focus.
  useEffect(() => {
    if (!checkFocus.current || result?.query !== query) return;
    checkFocus.current = false;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.matches(":disabled")) listRef.current?.focus();
  }, [result, query]);

  async function retry(order: OrderSummaryDto, button: HTMLElement): Promise<void> {
    // The button is disabled and then removed. The row stays unless a status filter hides it.
    const rowLink = query.status ? null : button.closest("tr")?.querySelector("a");
    (rowLink ?? listRef.current)?.focus();
    setRetryingIds((ids) => new Set(ids).add(order.id));
    try {
      await apiFetch<OrderDetailDto>(`/api/orders/${order.id}/retry`, { method: "POST" });
      toast.success(`The order for ${order.domain} is queued again.`);
    } catch (error) {
      toast.error(toMessage(error));
    } finally {
      setRetryingIds((ids) => {
        const next = new Set(ids);
        next.delete(order.id);
        return next;
      });
      // Also after a 409: the order is no longer what the row shows.
      reload();
    }
  }

  function changeFilters(filters: AdminFilterValues): void {
    if (filters.status === query.status && filters.provider === query.provider) return;
    setQuery({ ...filters, page: 1 });
  }

  const filtered = Boolean(query.status || query.provider);

  return (
    <div className="flex flex-col gap-6">
      <AdminFilters value={query} onChange={changeFilters} />

      <div
        ref={listRef}
        role="region"
        aria-label="Order list"
        aria-busy={!current}
        tabIndex={-1}
        className="flex flex-col gap-6"
      >
        {!current && !data && <TableSkeleton />}

        {current?.error && (
          <Card>
            <ErrorAlert
              message={current.error}
              onRetry={() => {
                checkFocus.current = true;
                reload();
              }}
            />
          </Card>
        )}

        {data && data.total === 0 && (
          <EmptyState
            title={filtered ? "No matching orders" : "No orders yet"}
            description={filtered ? "Try a different status or provider." : "Customer orders will show up here."}
          />
        )}

        {data && data.total > 0 && (
          <>
            <DataTable
              label="All orders"
              columns={COLUMNS}
              rows={data.items}
              getRowKey={(order) => order.id}
              getRowHref={(order) => `/orders/${order.id}`}
              getRowLabel={(order) => `View order ${order.domain}`}
              rowAction={(order) =>
                order.status === "FAILED" ? (
                  <Button
                    icon={<RotateCcw />}
                    loading={retryingIds.has(order.id)}
                    onClick={(event) => void retry(order, event.currentTarget)}
                  >
                    Retry
                  </Button>
                ) : null
              }
            />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={(page) => {
                checkFocus.current = true;
                setQuery({ ...query, page });
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
