"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AuthProvider } from "@/components/auth/auth-context";
import { LoginBootProvider } from "@/components/auth/login-boot-context";
import {
  ChromeBodyNavOverlay,
  ChromeBodyNavProvider,
} from "@/components/layout/chrome-body-nav-context";
import { ProfileEnterProvider } from "@/components/layout/profile-enter-context";
import { SiteHeader } from "@/components/layout/site-header";
import { OwnerExitProvider } from "@/components/owner/owner-exit-context";
import {
  ReservationChatProvider,
  useReservationChat,
} from "@/components/reservation-chat/reservation-chat-context";
import { isAdminPath, routes } from "@/lib/routes";
import { RSVD_SHELL_MAIN_ATTR } from "@/lib/use-lock-shell-scroll";
import { useVisualViewportFrame } from "@/lib/use-visual-viewport-frame";
import { useReturnGuard } from "./use-return-guard";

/**
 * Renders nothing. `useReturnGuard` reads `usePathname()`, which must sit
 * inside a `<Suspense>` boundary or it blocks prerendering of every route.
 */
function ReturnGuard() {
  useReturnGuard();
  return null;
}

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <LoginBootProvider>
        <Suspense fallback={<div className="min-h-dvh w-full bg-rsvd-bg" />}>
          <ReturnGuard />
          <ChromeBodyNavProvider>
            <ShellByPath>{children}</ShellByPath>
            <ChromeBodyNavOverlay />
          </ChromeBodyNavProvider>
        </Suspense>
      </LoginBootProvider>
    </AuthProvider>
  );
}

function ShellByPath({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Desktop layout is admin-only. Owner + member surfaces stay mobile-width
  // (max 480px) on every viewport, including large desktop windows.
  if (isAdminPath(pathname)) {
    return <div className="min-h-dvh w-full bg-rsvd-bg text-rsvd-text">{children}</div>;
  }
  return <MobileShell>{children}</MobileShell>;
}

function MobileShell({ children }: { children: ReactNode }) {
  return (
    <ReservationChatProvider>
      <ProfileEnterProvider>
        <OwnerExitProvider>
          <MobileShellFrame>{children}</MobileShellFrame>
        </OwnerExitProvider>
      </ProfileEnterProvider>
    </ReservationChatProvider>
  );
}

function MobileShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { activeChat } = useReservationChat();
  const chatOpen = Boolean(activeChat);
  // Login + reservation chat need the shell to track the keyboard so the
  // composer stays pinned to the visible bottom.
  const trackKeyboard =
    chatOpen ||
    pathname === routes.login ||
    pathname.startsWith(`${routes.login}/`);
  const shellRef = useVisualViewportFrame<HTMLDivElement>(trackKeyboard);

  return (
    <div
      ref={shellRef}
      className={`mx-auto flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-rsvd-surface pt-[env(safe-area-inset-top)] text-rsvd-text ${
        chatOpen ? "pb-0" : "pb-[env(safe-area-inset-bottom)]"
      }`}
    >
      <SiteHeader />
      <main
        {...{ [RSVD_SHELL_MAIN_ATTR]: "" }}
        className={`flex min-h-0 flex-1 flex-col bg-rsvd-surface ${
          chatOpen
            ? "relative overflow-hidden"
            : "overflow-y-auto"
        }`}
      >
        {children}
      </main>
    </div>
  );
}
