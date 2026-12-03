"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminExceptionForm } from "@/components/admin/admin-exception-form";
import { AdminExceptionsList } from "@/components/admin/admin-exceptions-list";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useAuth } from "@/components/auth/auth-context";
import type { AdminSpace, ExceptionDateRange } from "@/domain/admin-space";

type OwnerExceptionsPanelProps = {
  mode?: "list" | "form";
  exceptionId?: string;
};

/** Matched-store exception list/form for the owner mobile shell. */
export function OwnerExceptionsPanel({
  mode = "list",
  exceptionId,
}: OwnerExceptionsPanelProps) {
  const searchParams = useSearchParams();
  const spaceIdParam = searchParams.get("spaceId") ?? "";
  const { user, isReady, isLoggedIn } = useAuth();
  const [space, setSpace] = useState<AdminSpace | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady || !isLoggedIn || !user?.email || !user.ownerVerified) {
      return;
    }

    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await fetch(
          spaceIdParam
            ? `/api/owner/space?spaceId=${encodeURIComponent(spaceIdParam)}`
            : "/api/owner/space",
          {
          method: "GET",
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          space?: AdminSpace;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.space) {
          setLoadError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setSpace(null);
          setLoading(false);
          return;
        }
        setSpace(data.space);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setLoadError("네트워크 오류가 발생했습니다.");
          setSpace(null);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, user?.email, user?.ownerVerified, spaceIdParam]);

  if (loading) {
    return <ChromeBodyLoadingMessage className="px-0 py-0" />;
  }

  if (loadError || !space) {
    return (
      <p className="text-sm text-rsvd-danger" role="alert">
        {loadError ?? "연결된 매장을 찾을 수 없습니다."}
      </p>
    );
  }

  if (mode === "list") {
    return (
      <AdminExceptionsList key={space.id} space={space} variant="owner" />
    );
  }

  let exception: ExceptionDateRange | undefined;
  if (exceptionId) {
    exception = space.exceptions.find((item) => item.id === exceptionId);
    if (!exception) {
      return (
        <p className="text-sm text-rsvd-danger" role="alert">
          예외 날짜를 찾을 수 없습니다.
        </p>
      );
    }
  }

  return (
    <AdminExceptionForm
      key={`${space.id}-${exception?.id ?? "new"}`}
      space={space}
      exception={exception}
      variant="owner"
    />
  );
}
