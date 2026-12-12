// src/app/layout.tsx — fonts, header and toasts around every page (docs/UI_UX.md §3, §6, §8).
import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppHeader, type HeaderUser } from "@/components/app-header";
import { ToastProvider } from "@/components/ui/toast";
import { AppError } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { getPageSession } from "@/lib/page-session";
import { getUser } from "@/services/auth.service";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });

export const metadata: Metadata = {
  title: { default: "Mailbox Orders", template: "%s · Mailbox Orders" },
};

async function loadHeaderUser(): Promise<HeaderUser | null> {
  const session = await getPageSession();
  if (!session) return null;

  try {
    const { email } = await getUser(session.id);
    return { email, role: session.role };
  } catch (error) {
    // An AppError means the cookie outlived its user. Anything else is logged; either way the
    // page still renders its own states and Sign out stays reachable.
    if (!(error instanceof AppError)) {
      logger.error("could not load the header user", {
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
    }
    return { email: null, role: session.role };
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.JSX.Element> {
  const user = await loadHeaderUser();

  return (
    <html lang="en" className={`${inter.variable} ${jetBrainsMono.variable}`}>
      <body>
        <ToastProvider>
          <AppHeader user={user} />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
