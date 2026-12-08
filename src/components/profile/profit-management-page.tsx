"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import type { AdminSpace } from "@/domain/admin-space";
import {
  listProfitCostStoreOptions,
  PROFIT_COST_ADD_ARIA_LABEL,
  PROFIT_COST_REGISTER_TITLE,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  type ProfitCostStoreOption,
} from "@/domain/profit-management";
import { routes } from "@/lib/routes";

/** Same plus glyph as owner-home thumbnail +; tone follows page title text. */
function ProfitCostAddIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[2.375rem] w-[2.375rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
    >
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

/** 손익관리 desk — owner cost register; staff stays empty. */
export function ProfitManagementPage() {
  const router = useRouter();
  const { isReady, isLoggedIn, user } = useAuth();
  const canAccess = Boolean(user?.hasProfitManagement);
  const isOwnerDesk = Boolean(user?.ownerVerified);
  const [loadingStores, setLoadingStores] = useState(false);
  const [stores, setStores] = useState<ProfitCostStoreOption[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEndChromeBodyNavWhen(
    Boolean(isReady && isLoggedIn && canAccess && (!isOwnerDesk || !loadingStores)),
  );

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

  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess || !isOwnerDesk) {
      return;
    }
    let cancelled = false;
    async function load() {
      setLoadingStores(true);
      setError(null);
      try {
        const response = await fetch("/api/owner/spaces", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          spaces?: AdminSpace[];
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.spaces) {
          setError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setStores([]);
          setLoadingStores(false);
          return;
        }
        const next = listProfitCostStoreOptions(data.spaces);
        setStores(next);
        setSelectedSpaceId((current) =>
          current && next.some((row) => row.id === current) ? current : null,
        );
        setLoadingStores(false);
      } catch {
        if (!cancelled) {
          setError("매장 정보를 불러오지 못했습니다.");
          setStores([]);
          setLoadingStores(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, canAccess, isOwnerDesk]);

  if (!isReady || !isLoggedIn || !canAccess) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  // Staff (or profit access without owner verify): empty shell for now.
  if (!isOwnerDesk) {
    return <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface" />;
  }

  if (loadingStores) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-rsvd-surface">
      <div className="px-4 pb-24 pt-4">
        <div className="flex items-center gap-3">
          <h2 className="mt-[3px] min-w-0 flex-1 text-sm font-medium text-rsvd-text">
            {PROFIT_COST_REGISTER_TITLE}
          </h2>
          {selectedSpaceId ? (
            <button
              type="button"
              aria-label={PROFIT_COST_ADD_ARIA_LABEL}
              className="inline-flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center text-rsvd-text"
            >
              <ProfitCostAddIcon />
            </button>
          ) : null}
        </div>
        {error ? (
          <p className="mt-[17px] text-sm text-rsvd-danger" role="alert">
            {error}
          </p>
        ) : (
          <div
            className="mt-[17px] -mx-4 overflow-x-auto px-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            role="listbox"
            aria-label="비용 관리 매장"
            aria-orientation="horizontal"
          >
            {stores.length === 0 ? (
              <p className="whitespace-nowrap text-sm text-rsvd-text-muted">
                {PROFIT_COST_STORES_EMPTY_MESSAGE}
              </p>
            ) : (
              <div className="flex w-max flex-nowrap items-center gap-2">
                {stores.map((store) => {
                  const selected = store.id === selectedSpaceId;
                  return (
                    <button
                      key={store.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setSelectedSpaceId((current) =>
                          current === store.id ? null : store.id,
                        );
                      }}
                      className={`inline-flex h-9 shrink-0 items-center justify-center rounded-full border px-3.5 text-sm font-medium transition ${
                        selected
                          ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong"
                          : "border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg"
                      }`}
                    >
                      {store.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <div className="mt-[17px] -mx-4">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
