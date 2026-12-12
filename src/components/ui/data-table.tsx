"use client";

// src/components/ui/data-table.tsx — docs/UI_UX.md §6 and §12. Stacked cards under 768px.
// A row link is one <a> in the last cell, stretched over the row with ::after, so a row action sits
// beside the link (never inside it) and is raised above it.
// Cell content raised for its own tooltip (RelativeTime) covers the link, so the row also has onClick.
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";

export interface Column<Row> {
  id: string;
  /** Column header, also the field label on the stacked cards. */
  header: string;
  cell: (row: Row) => ReactNode;
  /** JetBrains Mono, for IDs and mailbox addresses. */
  mono?: boolean;
  /** Lets long text (domain, email, address, error) break; other cells stay on one line. */
  wrap?: boolean;
}

export interface DataTableProps<Row> {
  /** Accessible name of the table, for example "Orders". */
  label: string;
  columns: ReadonlyArray<Column<Row>>;
  rows: ReadonlyArray<Row>;
  getRowKey: (row: Row) => string;
  /** Makes the whole row a link with a chevron. Omit for tables without a detail page. */
  getRowHref?: (row: Row) => string;
  /** Screen reader name of the row link, for example "View order example.com". */
  getRowLabel?: (row: Row) => string;
  /** One extra control per row, for example Retry. Return null for rows without it. */
  rowAction?: (row: Row) => ReactNode;
}

const CELL = "max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 md:px-3 md:py-2";
const HEAD = "h-10 whitespace-nowrap px-4 md:px-3 text-left text-xs font-medium uppercase tracking-wide text-ink-muted";

export function DataTable<Row>({
  label,
  columns,
  rows,
  getRowKey,
  getRowHref,
  getRowLabel,
  rowAction,
}: DataTableProps<Row>): React.JSX.Element {
  const router = useRouter();

  function openRow(event: MouseEvent, href: string): void {
    const target = event.target as Element;
    if (target.closest("a, button, input, select, textarea, label")) return;
    if (window.getSelection()?.toString()) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) window.open(href, "_blank", "noopener");
    else router.push(href);
  }

  return (
    // relative: keeps the absolutely positioned sr-only header text inside the scroll area.
    <div className="md:relative md:overflow-x-auto md:rounded-card md:border md:border-line md:bg-surface">
      <table role="table" aria-label={label} className="w-full text-sm tabular-nums max-md:block">
        <thead role="rowgroup" className="bg-surface-muted max-md:sr-only">
          <tr role="row">
            {columns.map((column) => (
              <th key={column.id} role="columnheader" scope="col" className={HEAD}>
                {column.header}
              </th>
            ))}
            {rowAction && (
              <th role="columnheader" scope="col" className={HEAD}>
                <span className="sr-only">Action</span>
              </th>
            )}
            {getRowHref && (
              <th role="columnheader" scope="col" className={HEAD}>
                <span className="sr-only">Details</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-md:flex max-md:flex-col max-md:gap-4 md:divide-y md:divide-line">
          {rows.map((row) => {
            const action = rowAction?.(row);
            const href = getRowHref?.(row);
            return (
              <tr
                key={getRowKey(row)}
                role="row"
                onClick={href ? (event) => openRow(event, href) : undefined}
                className={`${href ? "cursor-pointer " : ""}relative transition-[background-color] duration-150 ease-out hover:bg-surface-muted max-md:flex max-md:flex-col max-md:gap-2 max-md:rounded-card max-md:border max-md:border-line max-md:bg-surface max-md:p-4 max-md:shadow-card md:h-14`}
              >
                {columns.map((column) => (
                  <td key={column.id} role="cell" className={CELL}>
                    <span aria-hidden="true" className="text-xs text-ink-muted md:hidden">
                      {column.header}
                    </span>
                    <span
                      className={`min-w-0 max-md:text-right ${column.wrap ? "wrap-anywhere md:inline-block md:min-w-40" : "md:whitespace-nowrap"} ${column.mono ? "font-mono" : ""}`}
                    >
                      {column.cell(row)}
                    </span>
                  </td>
                ))}
                {rowAction && (
                  <td role="cell" className={`${CELL} max-md:justify-end ${action ? "" : "max-md:hidden"}`}>
                    {action && <span className="relative z-10 inline-flex">{action}</span>}
                  </td>
                )}
                {href && (
                  <td role="cell" className={`${CELL} max-md:justify-end md:w-12`}>
                    <Link
                      href={href}
                      aria-label={getRowLabel?.(row) ?? "View details"}
                      className="inline-flex text-brand-700 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-700 max-md:after:rounded-card"
                    >
                      <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-4" />
                    </Link>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
