"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { routes } from "@/lib/routes";

/** Calendar placeholder page until the feature ships. */
export default function CalendarPage() {
  const router = useRouter();
  const { isReady, isLoggedIn } = useAuth();

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  if (!isReady || !isLoggedIn) {
    return (
      <ChromeBodyLoadingMessage className="flex flex-1 flex-col px-4 py-10" />
    );
  }

  return <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface" aria-hidden />;
}
