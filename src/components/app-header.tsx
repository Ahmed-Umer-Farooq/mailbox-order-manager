"use client";

// src/components/app-header.tsx — the sticky header of every signed-in screen (docs/UI_UX.md §8).
import { ListOrdered, LogOut, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { useToast } from "@/components/ui/toast";
import type { Role } from "@/generated/prisma/enums";

export interface HeaderUser {
  /** Null when it could not be loaded; Sign out stays available. */
  email: string | null;
  role: Role;
}

// The one nav link of each role; it is also the user's home, where the logo leads.
const ROLES = {
  CUSTOMER: { label: "Customer", Icon: UserRound, home: "/orders", nav: "Orders" },
  ADMIN: { label: "Admin", Icon: ShieldCheck, home: "/admin/orders", nav: "All orders" },
} as const;

/** The order detail page (/orders/:id) belongs to the nav link for both roles. */
function isInSection(pathname: string, home: string): boolean {
  return pathname === home || pathname.startsWith("/orders/");
}

export function AppHeader({ user }: { user: HeaderUser | null }): React.JSX.Element | null {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [leaving, startLeaving] = useTransition();

  if (!user || pathname === "/login") return null;

  const { label, Icon, home, nav } = ROLES[user.role];
  const active = isInSection(pathname, home);

  async function signOut(): Promise<void> {
    setSending(true);
    const signedOut = await fetch("/api/auth/logout", { method: "POST" }).then(
      (response) => response.ok,
      () => false, // network failure: same message as a refused request
    );
    setSending(false);
    if (!signedOut) {
      toast.error("Couldn't sign out. Try again.");
      return;
    }
    startLeaving(() => {
      router.replace("/login");
      router.refresh(); // the root layout is cached; this drops the signed-out user from it
    });
  }

  return (
    // The default brand-700 focus ring is too faint on brand-900, so the header uses brand-200.
    <header className="sticky top-0 z-40 bg-brand-900 text-white [&_:focus-visible]:outline-brand-200">
      <div className="mx-auto flex h-16 max-w-content items-center gap-4 px-6 md:gap-8 md:px-8">
        {/* On narrow screens the wordmark is hidden visually but still names the link. */}
        <Link href={home} className="inline-flex shrink-0 rounded-control max-sm:[&_svg+span]:sr-only">
          <Logo wordmark />
        </Link>

        <nav aria-label="Main">
          <Link
            href={home}
            aria-current={pathname === home ? "page" : active ? "true" : undefined}
            className={`inline-flex h-10 items-center gap-2 whitespace-nowrap border-b-2 text-sm underline-offset-4 transition-[color,border-color] duration-150 ease-out ${
              active ? "border-brand-200 text-brand-200" : "border-transparent text-white"
            } hover:underline`}
          >
            <ListOrdered aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
            {nav}
          </Link>
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-3">
          <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-pill bg-white/10 px-3 text-xs max-sm:hidden">
            <Icon aria-hidden="true" strokeWidth={1.75} className="size-4" />
            {label}
          </span>
          {user.email && (
            <span className="truncate text-sm max-md:hidden" title={user.email}>
              {user.email}
            </span>
          )}
          <Button
            variant="secondary"
            icon={<LogOut />}
            loading={sending || leaving}
            className="shrink-0"
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}
