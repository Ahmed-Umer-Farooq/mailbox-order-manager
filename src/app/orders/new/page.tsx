// src/app/orders/new/page.tsx — create an order (docs/UI_UX.md §9).
import type { Metadata } from "next";
import { OrderForm } from "@/components/orders/order-form";
import { PageHeader } from "@/components/ui/page-header";
import { requirePageUser } from "@/lib/page-session";

export const metadata: Metadata = { title: "Create order" };

export default async function NewOrderPage(): Promise<React.JSX.Element> {
  await requirePageUser("CUSTOMER");

  return (
    <main className="mx-auto w-full max-w-content p-6 md:p-8">
      <PageHeader title="Create order" description="Pre-warmed mailboxes are set up in the background." />
      <OrderForm />
    </main>
  );
}
