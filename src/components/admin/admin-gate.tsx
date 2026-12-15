"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { routes } from "@/lib/routes";

export function AdminGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, isReady, isLoggedIn } = useAuth();
  const allowed = Boolean(isReady && isLoggedIn && user?.role === "admin");
  useEndChromeBodyNavWhen(allowed);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn || !user) {
      router.replace(routes.login);
      return;
    }
    if (user.role !== "admin") {
      router.replace(routes.profileCalendar);
    }
  }, [isReady, isLoggedIn, user, router]);

  if (!allowed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-rsvd-bg px-6">
        <ChromeBodyLoadingMessage className="px-0 py-0" />
      </div>
    );
  }

  return <>{children}</>;
}
