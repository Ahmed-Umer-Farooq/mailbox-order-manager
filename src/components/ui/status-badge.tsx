// src/components/ui/status-badge.tsx — docs/UI_UX.md §2 and §6. Also the shared status and provider words.
import { CheckCircle2, Clock, Loader2, XCircle, type LucideIcon } from "lucide-react";
import type { OrderStatus, Provider } from "@/generated/prisma/enums";

/** Mailbox statuses are a subset of order statuses, so one map serves both. */
export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "Pending",
  PROVISIONING: "Provisioning",
  ACTIVE: "Active",
  FAILED: "Failed",
};

export const PROVIDER_LABELS: Record<Provider, string> = {
  google: "Google Workspace",
  microsoft: "Microsoft 365",
};

const STATUS_STYLES: Record<OrderStatus, { Icon: LucideIcon; color: string; iconClass: string }> = {
  PENDING: { Icon: Clock, color: "bg-pending-bg text-pending-fg", iconClass: "" },
  PROVISIONING: {
    Icon: Loader2,
    color: "bg-provisioning-bg text-provisioning-fg",
    iconClass: "animate-spin motion-reduce:animate-none",
  },
  ACTIVE: { Icon: CheckCircle2, color: "bg-active-bg text-active-fg", iconClass: "" },
  FAILED: { Icon: XCircle, color: "bg-failed-bg text-failed-fg", iconClass: "" },
};

export interface StatusBadgeProps {
  status: OrderStatus;
  /** No spinning, for history entries: that status is no longer running. */
  static?: boolean;
}

export function StatusBadge({ status, static: isStatic = false }: StatusBadgeProps): React.JSX.Element {
  const { Icon, color, iconClass } = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-pill px-2.5 text-xs font-medium ${color}`}
    >
      <Icon aria-hidden="true" strokeWidth={1.75} className={`size-4 shrink-0 ${isStatic ? "" : iconClass}`} />
      {STATUS_LABELS[status]}
    </span>
  );
}
