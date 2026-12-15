"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { routes } from "@/lib/routes";

type OwnerPageShellProps = {
  children?: ReactNode;
};

/** Auth + ownerVerified gate for 사장님 mobile pages. */
export function OwnerPageShell({ children }: OwnerPageShellProps) {
  const router = useRouter();
  const { user, isReady, isLoggedIn } = useAuth();
  const allowed = Boolean(isLoggedIn && user?.ownerVerified);
  useEndChromeBodyNavWhen(Boolean(isReady && allowed));

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
      return;
    }
    if (!user?.ownerVerified) {
      router.replace(routes.profileCalendar);
    }
  }, [isReady, isLoggedIn, user?.ownerVerified, router]);

  if (!isReady || !allowed) {
    return <ChromeBodyLoadingMessage />;
  }

  // Height follows content (no min-h-full) so main only scrolls until
  // the last controls reach the bottom of the viewport — not past empty space.
  // `relative` makes this the containing block for absolutely positioned
  // descendants (e.g. sr-only file inputs); otherwise they anchor to the
  // viewport and stretch the page scroll past the last button.
  return (
    <div className="relative bg-rsvd-surface px-4 pb-4 pt-4">{children}</div>
  );
}
