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

  return (
    <div className="profile-page-enter min-h-full bg-rsvd-bg px-4 pb-10 pt-4">
      {children}
    </div>
  );
}
