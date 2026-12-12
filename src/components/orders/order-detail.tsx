"use client";

// src/components/orders/order-detail.tsx — one order, shared by customer and admin: polls while the
// worker is busy and lets an admin retry a failed order (docs/UI_UX.md §9, §10).
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Mail,
  RotateCcw,
  UserRound,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AuditTimeline, formatDateTime } from "@/components/ui/audit-timeline";
import { Button, CopyIdButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ErrorAlert } from "@/components/ui/error-alert";
import { PageHeader } from "@/components/ui/page-header";
import { CardSkeleton, Skeleton, StatCardSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { PROVIDER_LABELS, StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import type { MailboxDto, OrderDetailDto } from "@/domain/types";
import type { OrderStatus } from "@/generated/prisma/enums";
import { ApiError, apiFetch, toMessage } from "./api";

const POLL_MS = 3000;

/** The status icons of docs/UI_UX.md §2; static here, only the badge spins. */
const STATUS_ICONS: Record<OrderStatus, LucideIcon> = {
  PENDING: Clock,
  PROVISIONING: Loader2,
  ACTIVE: CheckCircle2,
  FAILED: XCircle,
};

const MAILBOX_COLUMNS: ReadonlyArray<Column<MailboxDto>> = [
  { id: "position", header: "#", cell: (mailbox) => mailbox.position },
  { id: "address", header: "Address", mono: true, wrap: true, cell: (mailbox) => mailbox.address },
  { id: "status", header: "Status", cell: (mailbox) => <StatusBadge status={mailbox.status} /> },
  { id: "error", header: "Error", wrap: true, cell: (mailbox) => mailbox.error ?? "—" },
];

function isInProgress(status: OrderStatus): boolean {
  return status === "PENDING" || status === "PROVISIONING";
}

/** A bad or unknown id reads as "not found"; the API's 422 text is meant for forms. */
function loadMessage(error: unknown): string {
  return error instanceof ApiError && error.status === 422 ? "Order not found." : toMessage(error);
}

/** No answer or a server fault: worth asking again without the user. */
function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

export interface OrderDetailProps {
  orderId: string;
  isAdmin: boolean;
}

export function OrderDetail({ orderId, isAdmin }: OrderDetailProps): React.JSX.Element {
  const toast = useToast();
  const [order, setOrder] = useState<OrderDetailDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const statusArea = useRef<HTMLSpanElement>(null);

  // Bumping `attempt` reloads now and restarts polling.
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load(): Promise<void> {
      try {
        const next = await apiFetch<OrderDetailDto>(`/api/orders/${encodeURIComponent(orderId)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setOrder(next);
        setLoadError(null);
        if (isInProgress(next.status)) timer = setTimeout(() => void load(), POLL_MS);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(loadMessage(error));
        if (isTransient(error)) timer = setTimeout(() => void load(), POLL_MS);
      }
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [orderId, attempt]);

  function reload(): void {
    setLoadError(null);
    setAttempt((current) => current + 1);
  }

  async function retry(): Promise<void> {
    setRetrying(true);
    try {
      const next = await apiFetch<OrderDetailDto>(`/api/orders/${encodeURIComponent(orderId)}/retry`, {
        method: "POST",
      });
      setOrder(next);
      toast.success("Order queued for retry.");
    } catch (error) {
      toast.error(toMessage(error));
    } finally {
      setRetrying(false);
      // The Retry button goes away with the FAILED state; focus must not fall to <body>.
      statusArea.current?.focus();
      // Poll the new status, or show what someone else changed.
      reload();
    }
  }

  const shortId = `#${orderId.slice(0, 8)}`;

  if (!order) {
    return (
      <>
        <PageHeader title="Order" description={`Order ${shortId}`} />
        {loadError ? (
          <Card>
            <ErrorAlert message={loadError} onRetry={reload} />
          </Card>
        ) : (
          <div className="flex flex-col gap-6">
            <StatGrid>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </StatGrid>
            {/* The bars stand in for the h2 rows, so nothing shifts when the data arrives. */}
            <div className="flex flex-col gap-4">
              <Skeleton className="h-7 w-32" />
              <TableSkeleton />
            </div>
            <div className="flex flex-col gap-4">
              <Skeleton className="h-7 w-32" />
              <CardSkeleton />
            </div>
          </div>
        )}
      </>
    );
  }

  const StatusIcon = STATUS_ICONS[order.status];

  return (
    <>
      <PageHeader
        title={order.domain}
        description={
          <>
            <span>
              Order <span className="font-mono">{shortId}</span>
            </span>
            <CopyIdButton value={order.id} />
            {isAdmin && order.customerEmail && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <UserRound aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
                <span className="sr-only">Customer</span>
                <span className="wrap-anywhere">{order.customerEmail}</span>
              </span>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {loadError && (
          <Card>
            <ErrorAlert message={loadError} onRetry={reload} />
          </Card>
        )}
        {order.status === "FAILED" && (
          <ErrorAlert
            message={order.lastError ?? "This order failed."}
            action={
              isAdmin ? (
                <Button variant="primary" icon={<RotateCcw />} loading={retrying} onClick={() => void retry()}>
                  Retry
                </Button>
              ) : undefined
            }
          />
        )}
        <StatGrid>
          <StatCard
            icon={<StatusIcon />}
            label="Status"
            value={
              <span
                ref={statusArea}
                tabIndex={-1}
                role="group"
                aria-label="Order status"
                className="flex flex-wrap items-center gap-2"
              >
                <StatusBadge status={order.status} />
                {isInProgress(order.status) && <span className="text-xs text-ink-muted">Updating…</span>}
              </span>
            }
          />
          <StatCard icon={<Mail />} label="Provider" value={PROVIDER_LABELS[order.provider]} />
          <StatCard
            icon={<Inbox />}
            label="Mailboxes"
            value={`${order.activeMailboxCount} of ${order.mailboxCount} active`}
          />
          <StatCard icon={<CalendarClock />} label="Created" value={formatDateTime(order.createdAt)} />
        </StatGrid>
        <section className="flex flex-col gap-4">
          <h2 className="text-h2">Mailboxes</h2>
          <DataTable
            label="Mailboxes"
            columns={MAILBOX_COLUMNS}
            rows={order.mailboxes}
            getRowKey={(mailbox) => mailbox.id}
          />
        </section>
        <section className="flex flex-col gap-4">
          <h2 className="text-h2">Audit log</h2>
          <Card>
            <AuditTimeline events={order.events} />
          </Card>
        </section>
      </div>
    </>
  );
}
