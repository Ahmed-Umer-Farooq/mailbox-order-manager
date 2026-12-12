// src/app/orders/page.tsx — the customer's orders (docs/UI_UX.md §9).
import type { Metadata } from "next";
import { CustomerOrders } from "@/components/orders/order-table";
import { requirePageUser } from "@/lib/page-session";

export const metadata: Metadata = { title: "Your orders" };

export default async function OrdersPage(): Promise<React.JSX.Element> {
  await requirePageUser("CUSTOMER");

  return (
    <main className="mx-auto w-full max-w-content p-6 md:p-8">
      <CustomerOrders />
    </main>
  );
}
