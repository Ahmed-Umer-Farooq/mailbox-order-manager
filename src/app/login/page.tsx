// src/app/login/page.tsx — centered sign-in card; a signed-in user goes home (docs/UI_UX.md §8, §9).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/orders/login-form";
import { Card } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { PageHeader } from "@/components/ui/page-header";
import { getPageSession, homePathFor } from "@/lib/page-session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage(): Promise<React.JSX.Element> {
  const user = await getPageSession();
  if (user) redirect(homePathFor(user.role));

  return (
    <main className="flex min-h-screen items-center justify-center p-6 md:p-8">
      <div className="w-full max-w-100">
        <Card>
          <div>
            <div className="mb-4">
              <Logo size={48} />
            </div>
            <PageHeader title="Sign in" description="Use your company account." />
            <LoginForm
              homePaths={{ CUSTOMER: homePathFor("CUSTOMER"), ADMIN: homePathFor("ADMIN") }}
            />
          </div>
        </Card>
      </div>
    </main>
  );
}
