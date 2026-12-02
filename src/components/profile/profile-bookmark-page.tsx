"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { routes } from "@/lib/routes";

/** 설정 → 북마크. Body content lands later. */
export function ProfileBookmarkPage() {
  const router = useRouter();
  const { isReady, isLoggedIn } = useAuth();
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn));

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  if (!isReady || !isLoggedIn) {
    return <ChromeBodyLoadingMessage />;
  }

  return <div className="min-h-full bg-rsvd-surface" aria-label="북마크" />;
}
