// src/app/admin/orders/page.tsx — every customer's orders, admin only (docs/UI_UX.md §9).
import type { Metadata } from "next";
import { AdminOrders } from "@/components/orders/admin-orders";
import { PageHeader } from "@/components/ui/page-header";
import { requirePageUser } from "@/lib/page-session";

export const metadata: Metadata = { title: "All orders" };

export default async function AdminOrdersPage(): Promise<React.JSX.Element> {
  await requirePageUser("ADMIN");

  return (
    <main className="mx-auto w-full max-w-content p-6 md:p-8">
      <PageHeader title="All orders" description="Every customer's orders. Filter, open, and retry failed ones." />
      <AdminOrders />
    </main>
  );
}
