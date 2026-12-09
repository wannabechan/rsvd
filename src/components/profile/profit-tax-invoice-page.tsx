"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  useChromeBodyNav,
  useEndChromeBodyNavWhen,
} from "@/components/layout/chrome-body-nav-context";
import type { AdminSpace } from "@/domain/admin-space";
import {
  listProfitCostStoreOptions,
  PROFIT_COST_DESK_BACK_LINK_LABEL,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  PROFIT_TAX_INVOICE_TITLE,
  type ProfitCostStoreOption,
} from "@/domain/profit-management";
import { profileProfitForSpace, routes } from "@/lib/routes";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

/** 손익관리 → (세금)계산서확인 (증빙 자료 확인) 페이지. */
export function ProfitTaxInvoicePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedSpaceId = searchParams.get("spaceId")?.trim() || null;
  const { beginChromeBodyNav } = useChromeBodyNav();
  const { isReady, isLoggedIn, user } = useAuth();
  const isOwnerDesk = Boolean(user?.ownerVerified);
  const canAccess = Boolean(user?.hasProfitManagement) && isOwnerDesk;

  const [stores, setStores] = useState<ProfitCostStoreOption[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [loadingStores, setLoadingStores] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEndChromeBodyNavWhen(
    Boolean(isReady && isLoggedIn && canAccess && !loadingStores),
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
      router.replace(routes.profile);
      return;
    }
    if (!isOwnerDesk) {
      router.replace(routes.profileProfit);
    }
  }, [isReady, isLoggedIn, user?.hasProfitManagement, isOwnerDesk, router]);

  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess) {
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
        const options = listProfitCostStoreOptions(data.spaces);
        setStores(options);
        setSelectedSpaceId((current) => {
          const candidate =
            current ?? requestedSpaceId ?? getProfitSelectedSpaceId();
          const resolved =
            candidate && options.some((option) => option.id === candidate)
              ? candidate
              : null;
          setProfitSelectedSpaceId(resolved);
          return resolved;
        });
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
  }, [isReady, isLoggedIn, canAccess, requestedSpaceId]);

  if (!isReady || !isLoggedIn || !canAccess) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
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
        <div className="mt-[3px] flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-sm font-medium leading-5 text-rsvd-text">
            {PROFIT_TAX_INVOICE_TITLE}
          </h2>
          <button
            type="button"
            onClick={() => {
              const href = profileProfitForSpace(selectedSpaceId);
              beginChromeBodyNav(href);
              router.push(href);
            }}
            className="shrink-0 px-0 text-left text-xs font-normal text-rsvd-text-muted"
          >
            {PROFIT_COST_DESK_BACK_LINK_LABEL}
          </button>
        </div>

        {error ? (
          <p className="mt-[17px] text-sm text-rsvd-danger" role="alert">
            {error}
          </p>
        ) : (
          <div
            className="mt-[17px] -mx-4 overflow-x-auto px-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            role="listbox"
            aria-label="증빙 자료 확인 매장"
          >
            {stores.length === 0 ? (
              <p className="py-2 text-sm text-rsvd-text-muted">
                {PROFIT_COST_STORES_EMPTY_MESSAGE}
              </p>
            ) : (
              <div className="flex w-max items-center gap-2 pb-1">
                {stores.map((store) => {
                  const selected = selectedSpaceId === store.id;
                  return (
                    <button
                      key={store.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        const next =
                          selectedSpaceId === store.id ? null : store.id;
                        setSelectedSpaceId(next);
                        setProfitSelectedSpaceId(next);
                      }}
                      className={`inline-flex h-10 shrink-0 items-center justify-center rounded-full border px-4 text-sm font-medium transition ${
                        selected
                          ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand"
                          : "border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-tint"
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

        <div className="-mx-4 mt-4 min-h-32 bg-gradient-to-b from-rsvd-bg to-transparent">
          <hr
            className="border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
