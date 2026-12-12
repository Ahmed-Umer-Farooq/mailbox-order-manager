// src/app/orders/[id]/page.tsx — order detail for the owner and for admins (docs/UI_UX.md §9).
// The API enforces ownership; this page only needs a session.
import type { Metadata } from "next";
import { OrderDetail } from "@/components/orders/order-detail";
import { requirePageUser } from "@/lib/page-session";

export const metadata: Metadata = { title: "Order" };

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const user = await requirePageUser();
  const { id } = await params;

  return (
    <main className="mx-auto w-full max-w-content p-6 md:p-8">
      {/* The key resets the state when moving from one order to another. */}
      <OrderDetail key={id} orderId={id} isAdmin={user.role === "ADMIN"} />
    </main>
  );
}
