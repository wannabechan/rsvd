"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  useChromeBodyNav,
  useEndChromeBodyNavWhen,
} from "@/components/layout/chrome-body-nav-context";
import type { AdminSpace } from "@/domain/admin-space";
import {
  labelForProfitCostListPeriodFilter,
  listProfitCostListFilterMonthOptions,
  listProfitCostStoreOptions,
  PROFIT_COST_DESK_BACK_LINK_LABEL,
  PROFIT_COST_LIST_FILTER_FROM_1Y_LABEL,
  PROFIT_COST_LIST_FILTER_FROM_3M_LABEL,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  PROFIT_RESULT_EMPTY_MESSAGE,
  PROFIT_TAX_INVOICE_FILTER_ARIA_LABEL,
  PROFIT_TAX_INVOICE_FILTER_BASIS_LABEL,
  PROFIT_TAX_INVOICE_TITLE,
  type ProfitCostListPeriodFilter,
  type ProfitCostStoreOption,
} from "@/domain/profit-management";
import { routes } from "@/lib/routes";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

const FILTER_TRAILING_WIDTH_CLASS = "w-[8.125rem]";

function FilterComboChevron() {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 text-[0.55rem] leading-none text-rsvd-text-muted"
    >
      ▼
    </span>
  );
}

/** 손익관리 → 증빙자료확인 페이지. */
export function ProfitTaxInvoicePage() {
  const router = useRouter();
  const { beginChromeBodyNav } = useChromeBodyNav();
  const { isReady, isLoggedIn, user } = useAuth();
  const isOwnerDesk = Boolean(user?.ownerVerified);
  const canAccess = Boolean(user?.hasProfitManagement) && isOwnerDesk;

  const [stores, setStores] = useState<ProfitCostStoreOption[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [loadingStores, setLoadingStores] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const listFilterMonthOptions = useMemo(
    () => listProfitCostListFilterMonthOptions(),
    [],
  );

  const [listFilterOpen, setListFilterOpen] = useState(false);
  const [listPeriodFilter, setListPeriodFilter] =
    useState<ProfitCostListPeriodFilter>(
      () => `month:${listFilterMonthOptions[0]!.value}`,
    );
  const listFilterWrapRef = useRef<HTMLDivElement | null>(null);
  const listFilterListId = useId();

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
    if (!listFilterOpen) {
      return;
    }
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (
        listFilterWrapRef.current &&
        target &&
        !listFilterWrapRef.current.contains(target)
      ) {
        setListFilterOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setListFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [listFilterOpen]);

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
        const preferred = getProfitSelectedSpaceId();
        const resolved =
          preferred && options.some((option) => option.id === preferred)
            ? preferred
            : null;
        setSelectedSpaceId(resolved);
        setProfitSelectedSpaceId(resolved);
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
  }, [isReady, isLoggedIn, canAccess]);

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
              setProfitSelectedSpaceId(selectedSpaceId);
              beginChromeBodyNav(routes.profileProfit);
              router.push(routes.profileProfit);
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
              <p className="whitespace-nowrap text-sm text-rsvd-text-muted">
                {PROFIT_COST_STORES_EMPTY_MESSAGE}
              </p>
            ) : (
              <div className="flex w-max flex-nowrap items-center gap-2">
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

        <div className="mt-4 flex min-h-[2.375rem] items-center justify-end gap-2">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-[0.6875rem] leading-none text-rsvd-text">
              {PROFIT_TAX_INVOICE_FILTER_BASIS_LABEL}
            </span>
            <div
              ref={listFilterWrapRef}
              className={`relative ${FILTER_TRAILING_WIDTH_CLASS} shrink-0`}
            >
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={listFilterOpen}
                aria-controls={listFilterListId}
                aria-label={PROFIT_TAX_INVOICE_FILTER_ARIA_LABEL}
                onClick={() => {
                  setListFilterOpen((open) => !open);
                }}
                className="auth-input box-border flex h-[2.375rem] w-full items-center justify-between gap-1 rounded-xl border border-rsvd-border bg-rsvd-surface px-2.5 text-left text-xs leading-normal text-rsvd-text"
              >
                <span className="min-w-0 truncate text-rsvd-text">
                  {labelForProfitCostListPeriodFilter(listPeriodFilter)}
                </span>
                <FilterComboChevron />
              </button>
              {listFilterOpen ? (
                <ul
                  id={listFilterListId}
                  role="listbox"
                  aria-label={PROFIT_TAX_INVOICE_FILTER_ARIA_LABEL}
                  className="absolute right-0 z-20 mt-1 max-h-[19.2rem] w-full overflow-y-auto rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                >
                  {(
                    [
                      {
                        value: "from-3m" as const,
                        label: PROFIT_COST_LIST_FILTER_FROM_3M_LABEL,
                      },
                      {
                        value: "from-1y" as const,
                        label: PROFIT_COST_LIST_FILTER_FROM_1Y_LABEL,
                      },
                    ] as const
                  ).map((option) => {
                    const selected = listPeriodFilter === option.value;
                    return (
                      <li
                        key={option.value}
                        role="option"
                        aria-selected={selected}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setListPeriodFilter(option.value);
                            setListFilterOpen(false);
                          }}
                          className={`flex w-full px-3 py-2 text-left text-[0.9rem] transition ${
                            selected
                              ? "bg-rsvd-tint text-rsvd-text"
                              : "text-rsvd-text hover:bg-rsvd-bg"
                          }`}
                        >
                          {option.label}
                        </button>
                      </li>
                    );
                  })}
                  <li
                    role="separator"
                    aria-hidden="true"
                    className="my-1 border-0 border-t border-rsvd-border"
                  />
                  {listFilterMonthOptions.map((option) => {
                    const value =
                      `month:${option.value}` as ProfitCostListPeriodFilter;
                    const selected = listPeriodFilter === value;
                    return (
                      <li
                        key={option.value}
                        role="option"
                        aria-selected={selected}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setListPeriodFilter(value);
                            setListFilterOpen(false);
                          }}
                          className={`flex w-full px-3 py-2 text-left text-[0.9rem] tabular-nums transition ${
                            selected
                              ? "bg-rsvd-tint text-rsvd-text"
                              : "text-rsvd-text hover:bg-rsvd-bg"
                          }`}
                        >
                          {option.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </div>
        </div>

        <div className="-mx-4 mt-4 min-h-32 bg-gradient-to-b from-rsvd-bg to-transparent">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          <p
            className="mt-4 px-4 text-sm text-rsvd-disabled-bg"
            role="status"
            aria-live="polite"
          >
            {PROFIT_RESULT_EMPTY_MESSAGE}
          </p>
        </div>
      </div>
    </div>
  );
}
