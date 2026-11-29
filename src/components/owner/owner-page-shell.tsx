"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { routes } from "@/lib/routes";

type OwnerPageShellProps = {
  children?: ReactNode;
};

/** Auth + ownerVerified gate for 사장님 mobile pages. */
export function OwnerPageShell({ children }: OwnerPageShellProps) {
  const router = useRouter();
  const { user, isReady, isLoggedIn } = useAuth();
  const allowed = Boolean(isLoggedIn && user?.ownerVerified);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
      return;
    }
    if (!user?.ownerVerified) {
      router.replace(routes.profile);
    }
  }, [isReady, isLoggedIn, user?.ownerVerified, router]);

  if (!isReady || !allowed) {
    return (
      <div className="px-4 py-10">
        <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
      </div>
    );
  }

  // Height follows content (no min-h-full) so main only scrolls until
  // the last controls reach the bottom of the viewport — not past empty space.
  return (
    <div className="bg-rsvd-surface px-4 pb-4 pt-4">{children}</div>
  );
}
