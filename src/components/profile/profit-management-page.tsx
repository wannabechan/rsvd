"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { routes } from "@/lib/routes";

/** Empty 손익관리 desk — owner/staff of profit-enabled stores. */
export function ProfitManagementPage() {
  const router = useRouter();
  const { isReady, isLoggedIn, user } = useAuth();
  const canAccess = Boolean(user?.hasProfitManagement);
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn && canAccess));

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
      return;
    }
    if (!user?.hasProfitManagement) {
      router.replace(routes.profileSymbol);
    }
  }, [isReady, isLoggedIn, user?.hasProfitManagement, router]);

  if (!isReady || !isLoggedIn || !canAccess) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  return <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface" />;
}
