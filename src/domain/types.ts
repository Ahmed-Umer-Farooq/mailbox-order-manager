// src/domain/types.ts — shapes that leave the server (docs/API_ENDPOINTS.md §5). Types only.
import type {
  ActorType,
  MailboxStatus,
  OrderStatus,
  Provider,
  Role,
} from "@/generated/prisma/enums";

export interface UserDto {
  id: string;
  email: string;
  role: Role;
}

export interface OrderSummaryDto {
  id: string;
  domain: string;
  provider: Provider;
  mailboxCount: number;
  /** Added to the documented shape: lists and detail show "k of n active". */
  activeMailboxCount: number;
  status: OrderStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  /** Added to the documented shape: present only when the viewer is an admin. */
  customerEmail?: string;
}

export interface MailboxDto {
  id: string;
  position: number;
  address: string;
  status: MailboxStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderEventDto {
  /** order_events.id is a bigint, so it travels as a string. */
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: ActorType;
  /** Email for CUSTOMER and ADMIN, worker id for WORKER. */
  actor: string;
  reason: string | null;
  createdAt: string;
}

export interface OrderDetailDto extends OrderSummaryDto {
  mailboxes: MailboxDto[];
  /** Oldest first. */
  events: OrderEventDto[];
}

export interface OrderPageDto {
  items: OrderSummaryDto[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown };
}
