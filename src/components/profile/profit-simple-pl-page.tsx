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
  buildProfitPlAccountDetail,
  buildProfitPlAllStoresSummary,
  buildProfitPlCostBreakdown,
  currentProfitCostPeriodYm,
  formatProfitCostAmountDisplay,
  formatProfitCostListFilterMonthLabel,
  formatProfitPlAccountDetailTitle,
  formatProfitPlAllStoresSummaryTitle,
  formatProfitPlAmountOrMasked,
  formatProfitPlCostTableTitle,
  formatProfitPlSalesDisplay,
  formatProfitPlSalesModalTitle,
  formatProfitPlSignedWonDisplay,
  formatProfitPlSignedWonOrMasked,
  formatProfitPlStoreDetailLabel,
  formatProfitPlSummaryTitle,
  isProfitCostLaborAccount,
  listProfitCostListFilterMonthOptions,
  listProfitCostStoreOptions,
  parseProfitCostAmount,
  profitPlPeriodHasLaborCosts,
  resolveProfitDeskPeriodYm,
  PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER,
  PROFIT_COST_AMOUNT_MASKED_DISPLAY,
  PROFIT_COST_CONFIRM_LABEL,
  PROFIT_COST_DESK_BACK_LINK_LABEL,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  PROFIT_SIMPLE_PL_FILTER_ARIA_LABEL,
  PROFIT_SIMPLE_PL_FILTER_BASIS_LABEL,
  PROFIT_PL_COST_TABLE_DISCLAIMERS,
  PROFIT_PL_DETAIL_TABLE_HEADERS,
  PROFIT_PL_OUTSIDE_TRANSFER_LINK_LABEL,
  PROFIT_PL_SALES_EDIT_ARIA_LABEL,
  PROFIT_PL_SALES_INPUT_LABEL,
  PROFIT_PL_SALES_PLACEHOLDER,
  PROFIT_PL_SALES_SAVE_LABEL,
  PROFIT_PL_SELECT_STORE_MESSAGE,
  PROFIT_PL_SUMMARY_ROW_LABELS,
  PROFIT_PL_TABLE_HEADERS,
  PROFIT_PL_TOTAL_LABEL,
  PROFIT_RESULT_EMPTY_MESSAGE,
  PROFIT_SIMPLE_PL_TITLE,
  sanitizeProfitCostAmountInput,
  shouldMaskProfitPlLaborRelatedAmounts,
  type ProfitCostEntry,
  type ProfitCostStoreOption,
} from "@/domain/profit-management";
import { brandLogos } from "@/lib/brand-assets";
import { ProfitCostComboChevron } from "@/components/profile/profit-cost-row-elements";
import { routes } from "@/lib/routes";
import {
  getProfitSelectedPeriodYm,
  setProfitSelectedPeriodYm,
} from "@/lib/profit-selected-period";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

/** Matches cost-desk trailing combo width (cart + 결제완료 + toggle). */
const PROFIT_PL_FILTER_WIDTH_CLASS = "w-[8.125rem]";

const INPUT_CLASS_BASE =
  "auth-input box-border w-full rounded-xl border border-rsvd-border px-3.5 py-2.5 text-[16px] leading-normal text-rsvd-text";

function fieldInputClass(): string {
  return `${INPUT_CLASS_BASE} placeholder:text-rsvd-text-muted bg-rsvd-surface`;
}

/** Fold toggle triangle next to 총매출 / 총비용 on the all-store summary. */
function AllStoresFoldTriangle({ expanded }: { expanded: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-[0.65em] w-[0.65em] shrink-0 items-center justify-center"
    >
      <svg
        viewBox="0 0 12 8"
        className={`absolute h-[0.65em] w-[0.65em] text-rsvd-text-muted transition-transform ${
          expanded ? "rotate-180" : ""
        }`}
        aria-hidden="true"
      >
        <path fill="currentColor" d="M1.2 1.5h9.6L6 6.5 1.2 1.5z" />
      </svg>
    </span>
  );
}

/** 간이손익표 — store strip + month filter; results TBD. Owner only. */
export function ProfitSimplePlPage() {
  const router = useRouter();
  const { beginChromeBodyNav } = useChromeBodyNav();
  const { isReady, isLoggedIn, user } = useAuth();
  const canAccess = Boolean(user?.hasProfitManagement);
  const isOwnerDesk = Boolean(user?.ownerVerified);
  const [loadingStores, setLoadingStores] = useState(false);
  const [stores, setStores] = useState<ProfitCostStoreOption[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [entriesBySpaceId, setEntriesBySpaceId] = useState<
    Record<string, ProfitCostEntry[]>
  >({});
  const [salesBySpaceId, setSalesBySpaceId] = useState<
    Record<string, Record<string, number>>
  >({});
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [salesModalOpen, setSalesModalOpen] = useState(false);
  const [salesInput, setSalesInput] = useState("");
  const [savingSales, setSavingSales] = useState(false);
  const [salesError, setSalesError] = useState<string | null>(null);
  const [selectStoreHint, setSelectStoreHint] = useState(false);
  const selectStoreHintTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [periodFilterOpen, setPeriodFilterOpen] = useState(false);
  const periodFilterOptions = useMemo(
    () => listProfitCostListFilterMonthOptions(),
    [],
  );
  const [selectedPeriodYm, setSelectedPeriodYm] = useState(() =>
    resolveProfitDeskPeriodYm({
      sharedPeriodYm: getProfitSelectedPeriodYm(),
      monthOptions: listProfitCostListFilterMonthOptions(),
      fallbackPeriodYm: currentProfitCostPeriodYm(),
    }),
  );
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [allStoresSalesExpanded, setAllStoresSalesExpanded] = useState(false);
  const [allStoresCostExpanded, setAllStoresCostExpanded] = useState(false);
  const [allStoresProfitExpanded, setAllStoresProfitExpanded] = useState(false);
  const periodFilterListId = useId();
  const periodFilterWrapRef = useRef<HTMLDivElement | null>(null);

  useEndChromeBodyNavWhen(
    Boolean(
      isReady &&
        isLoggedIn &&
        canAccess &&
        isOwnerDesk &&
        !loadingStores,
    ),
  );

  // Re-read shared YM on client mount (SSR has no sessionStorage).
  // Do not write fallback latest into shared — cost range filters stay intact
  // until the user explicitly picks a month here.
  useEffect(() => {
    const periodYm = resolveProfitDeskPeriodYm({
      sharedPeriodYm: getProfitSelectedPeriodYm(),
      monthOptions: periodFilterOptions,
      fallbackPeriodYm: currentProfitCostPeriodYm(),
    });
    setSelectedPeriodYm(periodYm);
  }, [periodFilterOptions]);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
      return;
    }
    if (!canAccess) {
      router.replace(routes.profileCalendar);
      return;
    }
    // Staff: no P&L desk — always land on cost management.
    if (!isOwnerDesk) {
      beginChromeBodyNav(routes.profileProfit);
      router.replace(routes.profileProfit);
    }
  }, [
    isReady,
    isLoggedIn,
    canAccess,
    isOwnerDesk,
    router,
    beginChromeBodyNav,
  ]);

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
        const preferred = getProfitSelectedSpaceId();
        const resolved =
          preferred && next.some((row) => row.id === preferred)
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
  }, [isReady, isLoggedIn, canAccess, isOwnerDesk]);

  useEffect(() => {
    if (stores.length === 0) {
      setEntriesBySpaceId({});
      setSalesBySpaceId({});
      setLoadingEntries(false);
      return;
    }
    const spaceIds = stores.map((store) => store.id);
    const controller = new AbortController();
    async function loadAllStores() {
      setLoadingEntries(true);
      try {
        const results = await Promise.all(
          spaceIds.map(async (spaceId) => {
            try {
              const [costsRes, salesRes] = await Promise.all([
                fetch(
                  `/api/owner/profit-costs?spaceId=${encodeURIComponent(spaceId)}`,
                  { credentials: "same-origin", signal: controller.signal },
                ),
                fetch(
                  `/api/owner/profit-sales?spaceId=${encodeURIComponent(spaceId)}`,
                  { credentials: "same-origin", signal: controller.signal },
                ),
              ]);
              const [costsData, salesData] = (await Promise.all([
                costsRes.json(),
                salesRes.json(),
              ])) as [
                { ok?: boolean; entries?: ProfitCostEntry[] },
                { ok?: boolean; salesByPeriod?: Record<string, number> },
              ];
              return {
                spaceId,
                entries:
                  costsRes.ok && costsData.ok && Array.isArray(costsData.entries)
                    ? costsData.entries
                    : [],
                salesByPeriod:
                  salesRes.ok &&
                  salesData.ok &&
                  salesData.salesByPeriod &&
                  typeof salesData.salesByPeriod === "object"
                    ? salesData.salesByPeriod
                    : {},
              };
            } catch (error) {
              if (error instanceof DOMException && error.name === "AbortError") {
                throw error;
              }
              return {
                spaceId,
                entries: [] as ProfitCostEntry[],
                salesByPeriod: {} as Record<string, number>,
              };
            }
          }),
        );
        if (controller.signal.aborted) {
          return;
        }
        const nextEntries: Record<string, ProfitCostEntry[]> = {};
        const nextSales: Record<string, Record<string, number>> = {};
        for (const row of results) {
          nextEntries[row.spaceId] = row.entries;
          nextSales[row.spaceId] = row.salesByPeriod;
        }
        setEntriesBySpaceId(nextEntries);
        setSalesBySpaceId(nextSales);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setEntriesBySpaceId({});
          setSalesBySpaceId({});
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingEntries(false);
        }
      }
    }
    void loadAllStores();
    return () => {
      controller.abort();
    };
  }, [stores]);

  useEffect(() => {
    return () => {
      if (selectStoreHintTimerRef.current !== null) {
        window.clearTimeout(selectStoreHintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!periodFilterOpen) {
      return;
    }
    function onPointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (
        periodFilterWrapRef.current &&
        !periodFilterWrapRef.current.contains(target)
      ) {
        setPeriodFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [periodFilterOpen]);

  const selectedStore =
    stores.find((store) => store.id === selectedSpaceId) ?? null;

  const entries =
    selectedSpaceId != null ? (entriesBySpaceId[selectedSpaceId] ?? []) : [];
  const salesByPeriod =
    selectedSpaceId != null ? (salesBySpaceId[selectedSpaceId] ?? {}) : {};

  const savedSalesAmount =
    selectedStore && typeof salesByPeriod[selectedPeriodYm] === "number"
      ? salesByPeriod[selectedPeriodYm]
      : null;

  const {
    rows: breakdownRows,
    totalExclVat,
    totalSalesShareLabel,
  } = useMemo(
    () =>
      buildProfitPlCostBreakdown(entries, selectedPeriodYm, savedSalesAmount),
    [entries, selectedPeriodYm, savedSalesAmount],
  );
  const maskLaborRelated = shouldMaskProfitPlLaborRelatedAmounts({
    viewerIsStoreOwner: isOwnerDesk,
    hasLaborCostsInPeriod: profitPlPeriodHasLaborCosts(
      entries,
      selectedPeriodYm,
    ),
  });
  const allStoresSummary = useMemo(
    () =>
      buildProfitPlAllStoresSummary({
        stores,
        periodYm: selectedPeriodYm,
        entriesBySpaceId,
        salesBySpaceId,
      }),
    [stores, selectedPeriodYm, entriesBySpaceId, salesBySpaceId],
  );
  const accountDetail = useMemo(
    () =>
      selectedStore && selectedAccount
        ? buildProfitPlAccountDetail(entries, selectedPeriodYm, selectedAccount)
        : null,
    [entries, selectedAccount, selectedPeriodYm, selectedStore],
  );
  const maskSelectedAccountDetail =
    maskLaborRelated &&
    selectedAccount != null &&
    isProfitCostLaborAccount(selectedAccount);

  if (!isReady || !isLoggedIn || !canAccess || !isOwnerDesk) {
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

  const selectedPeriodLabel = (() => {
    const match = /^(\d{4})-(\d{2})$/.exec(selectedPeriodYm);
    if (!match) {
      return selectedPeriodYm;
    }
    return formatProfitCostListFilterMonthLabel(
      Number(match[1]),
      Number(match[2]),
    );
  })();

  function flashSelectStoreHint() {
    setSelectStoreHint(true);
    if (selectStoreHintTimerRef.current !== null) {
      window.clearTimeout(selectStoreHintTimerRef.current);
    }
    selectStoreHintTimerRef.current = window.setTimeout(() => {
      setSelectStoreHint(false);
    }, 2000);
  }

  function openSalesModal() {
    if (!selectedStore) {
      flashSelectStoreHint();
      return;
    }
    setSalesError(null);
    setSalesInput(
      savedSalesAmount !== null
        ? formatProfitCostAmountDisplay(savedSalesAmount)
        : "",
    );
    setSalesModalOpen(true);
  }

  function openOutsideTransferDetail() {
    setSelectedAccount(PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER);
  }

  async function saveSales() {
    if (!selectedStore || savingSales) {
      return;
    }
    const trimmed = salesInput.trim();
    const parsed = trimmed === "" ? null : parseProfitCostAmount(trimmed);
    if (trimmed !== "" && parsed === null) {
      setSalesError("올바른 금액을 입력해 주세요.");
      return;
    }
    setSavingSales(true);
    setSalesError(null);
    try {
      const response = await fetch("/api/owner/profit-sales", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          spaceId: selectedStore.id,
          periodYm: selectedPeriodYm,
          amount: parsed,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        salesByPeriod?: Record<string, number>;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.salesByPeriod) {
        setSalesError(data.error ?? "매출 저장에 실패했습니다.");
        setSavingSales(false);
        return;
      }
      setSalesBySpaceId((current) => ({
        ...current,
        [selectedStore.id]: data.salesByPeriod!,
      }));
      setSavingSales(false);
      setSalesModalOpen(false);
    } catch {
      setSalesError("네트워크 오류가 발생했습니다.");
      setSavingSales(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-rsvd-surface">
      <div className="px-4 pb-6 pt-4">
        <div className="mt-[3px] flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-sm font-medium leading-5 text-rsvd-text">
            {PROFIT_SIMPLE_PL_TITLE}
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
            aria-label="손익 관리 매장"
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

        <div className="mt-4 flex min-h-[2.375rem] items-center justify-between gap-2">
          {selectStoreHint ? (
            <p
              className="text-sm text-rsvd-text-muted"
              role="status"
              aria-live="polite"
            >
              {PROFIT_PL_SELECT_STORE_MESSAGE}
            </p>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-1 pl-[2px]">
                {savedSalesAmount !== null ? (
                  <>
                    <span className="truncate text-sm font-medium tabular-nums text-rsvd-text">
                      {formatProfitPlSalesDisplay(savedSalesAmount)}
                    </span>
                    <button
                      type="button"
                      aria-label={PROFIT_PL_SALES_EDIT_ARIA_LABEL}
                      onClick={openSalesModal}
                      className="-ml-[3px] inline-flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center rounded-full transition hover:bg-rsvd-tint"
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 bg-rsvd-text"
                        style={{
                          WebkitMaskImage: `url(${brandLogos.symbolEdit})`,
                          WebkitMaskRepeat: "no-repeat",
                          WebkitMaskPosition: "center",
                          WebkitMaskSize: "contain",
                          maskImage: `url(${brandLogos.symbolEdit})`,
                          maskRepeat: "no-repeat",
                          maskPosition: "center",
                          maskSize: "contain",
                        }}
                      />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={openSalesModal}
                    className="inline-flex h-[2.375rem] shrink-0 items-center justify-center whitespace-nowrap text-sm font-medium text-rsvd-text underline underline-offset-2"
                  >
                    {PROFIT_PL_SALES_INPUT_LABEL}
                  </button>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-[0.6875rem] leading-none text-rsvd-text">
              {PROFIT_SIMPLE_PL_FILTER_BASIS_LABEL}
            </span>
            <div
              ref={periodFilterWrapRef}
              className={`relative ${PROFIT_PL_FILTER_WIDTH_CLASS} shrink-0`}
            >
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={periodFilterOpen}
                aria-controls={periodFilterListId}
                aria-label={PROFIT_SIMPLE_PL_FILTER_ARIA_LABEL}
                onClick={() => {
                  setPeriodFilterOpen((open) => !open);
                }}
                className={`${fieldInputClass()} flex h-[2.375rem] items-center justify-between gap-1 px-2.5 text-left text-xs`}
              >
                <span className="min-w-0 truncate tabular-nums text-rsvd-text">
                  {selectedPeriodLabel}
                </span>
                <ProfitCostComboChevron />
              </button>
              {periodFilterOpen ? (
                <ul
                  id={periodFilterListId}
                  role="listbox"
                  aria-label={PROFIT_SIMPLE_PL_FILTER_ARIA_LABEL}
                  className="absolute right-0 z-20 mt-1 max-h-[19.2rem] w-full overflow-y-auto rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                >
                  {periodFilterOptions.map((option) => {
                    const selected = selectedPeriodYm === option.value;
                    return (
                      <li
                        key={option.value}
                        role="option"
                        aria-selected={selected}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPeriodYm(option.value);
                            setProfitSelectedPeriodYm(option.value);
                            setPeriodFilterOpen(false);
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
            </>
          )}
        </div>

        <div className="-mx-4 mt-4 min-h-32 bg-gradient-to-b from-rsvd-bg to-transparent">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          {loadingEntries ? (
            <div className="px-4 pt-4">
              <ChromeBodyLoadingMessage className="px-0 py-0" />
            </div>
          ) : !selectedStore ? (
            <p
              className="mt-4 px-4 text-sm text-rsvd-disabled-bg"
              role="status"
              aria-live="polite"
            >
              {PROFIT_RESULT_EMPTY_MESSAGE}
            </p>
          ) : (
            <div className="px-4 pt-4">
              <p className="mt-[3px] mb-[13px] text-sm font-medium text-rsvd-text">
                {formatProfitPlCostTableTitle(
                  selectedStore.name,
                  selectedPeriodLabel,
                )}
              </p>
              <div className="overflow-hidden rounded-xl border border-rsvd-border bg-rsvd-surface">
                <table className="w-full border-collapse text-xs text-rsvd-text">
                  <thead>
                    <tr className="border-b border-rsvd-border bg-rsvd-bg text-rsvd-text-muted">
                      <th
                        scope="col"
                        className="px-3 py-2.5 text-left font-medium"
                      >
                        {PROFIT_PL_TABLE_HEADERS[0]}
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2.5 text-right font-medium"
                      >
                        {PROFIT_PL_TABLE_HEADERS[1]}
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2.5 text-right font-medium"
                      >
                        {PROFIT_PL_TABLE_HEADERS[2]}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownRows.map((row) => {
                      const maskRow =
                        maskLaborRelated &&
                        isProfitCostLaborAccount(row.account);
                      return (
                      <tr
                        key={row.account}
                        className="border-b border-rsvd-border last:border-b-0"
                      >
                        <td className="px-3 py-2.5 text-left font-normal text-rsvd-text">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAccount(row.account);
                            }}
                            className="w-full text-left font-normal text-rsvd-text underline-offset-2 hover:underline"
                          >
                            {row.account}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                          {formatProfitPlAmountOrMasked(
                            row.amountExclVat,
                            maskRow,
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text-muted">
                          {maskRow
                            ? PROFIT_COST_AMOUNT_MASKED_DISPLAY
                            : row.salesShareLabel}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-rsvd-border bg-rsvd-bg font-medium text-rsvd-text">
                      <td className="px-3 py-2.5 text-left">
                        {PROFIT_PL_TOTAL_LABEL}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatProfitPlAmountOrMasked(
                          totalExclVat,
                          maskLaborRelated,
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {maskLaborRelated
                          ? PROFIT_COST_AMOUNT_MASKED_DISPLAY
                          : totalSalesShareLabel}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="mt-6 mb-[13px] text-sm font-medium text-rsvd-text">
                {formatProfitPlSummaryTitle(
                  selectedStore.name,
                  selectedPeriodLabel,
                )}
              </p>
              <div className="overflow-hidden rounded-xl border border-rsvd-border bg-rsvd-surface">
                <table className="w-full border-collapse text-xs text-rsvd-text">
                  <tbody>
                    <tr className="border-b border-rsvd-border">
                      <td className="px-3 py-2.5 text-left font-normal text-rsvd-text">
                        {PROFIT_PL_SUMMARY_ROW_LABELS.totalSales}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                        {savedSalesAmount !== null
                          ? formatProfitPlSignedWonDisplay(savedSalesAmount)
                          : "-"}
                      </td>
                    </tr>
                    <tr className="border-b border-rsvd-border">
                      <td className="px-3 py-2.5 text-left font-normal text-rsvd-text">
                        {PROFIT_PL_SUMMARY_ROW_LABELS.totalCost}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                        {formatProfitPlSignedWonOrMasked(
                          totalExclVat,
                          maskLaborRelated,
                        )}
                      </td>
                    </tr>
                    <tr className="bg-rsvd-bg font-medium text-rsvd-text">
                      <td className="px-3 py-2.5 text-left">
                        {PROFIT_PL_SUMMARY_ROW_LABELS.simpleProfit}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {savedSalesAmount !== null
                          ? formatProfitPlSignedWonOrMasked(
                              savedSalesAmount - totalExclVat,
                              maskLaborRelated,
                            )
                          : "-"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {stores.length > 0 ? (
                <>
                  <p className="mt-6 mb-[13px] text-sm font-medium text-rsvd-text">
                    {formatProfitPlAllStoresSummaryTitle(
                      user?.nickname?.trim() || "회원",
                      selectedPeriodLabel,
                    )}
                  </p>
                  <div className="overflow-hidden rounded-xl border border-rsvd-border bg-rsvd-surface">
                    <table className="w-full border-collapse text-xs text-rsvd-text">
                      <tbody>
                        <tr className="border-b border-rsvd-border">
                          <td className="px-3 py-2.5 text-left font-normal text-rsvd-text">
                            <button
                              type="button"
                              aria-expanded={allStoresSalesExpanded}
                              aria-label={`${PROFIT_PL_SUMMARY_ROW_LABELS.totalSales} 매장별 내역 ${allStoresSalesExpanded ? "접기" : "펼치기"}`}
                              onClick={() => {
                                setAllStoresSalesExpanded((open) => !open);
                              }}
                              className="inline-flex items-center gap-1.5 text-left font-normal text-rsvd-text"
                            >
                              {PROFIT_PL_SUMMARY_ROW_LABELS.totalSales}
                              <AllStoresFoldTriangle
                                expanded={allStoresSalesExpanded}
                              />
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                            {formatProfitPlSignedWonDisplay(
                              allStoresSummary.totalSales,
                            )}
                          </td>
                        </tr>
                        {allStoresSalesExpanded
                          ? allStoresSummary.salesRows.map((row) => (
                              <tr
                                key={`sales-${row.spaceId}`}
                                className="border-b border-rsvd-border"
                              >
                                <td className="px-3 py-2.5 pl-6 text-left font-normal text-rsvd-text-muted">
                                  {formatProfitPlStoreDetailLabel(
                                    row.storeName,
                                    row.sharePercentLabel,
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text-muted">
                                  {formatProfitPlSignedWonDisplay(row.amount)}
                                </td>
                              </tr>
                            ))
                          : null}
                        <tr className="border-b border-rsvd-border">
                          <td className="px-3 py-2.5 text-left font-normal text-rsvd-text">
                            <button
                              type="button"
                              aria-expanded={allStoresCostExpanded}
                              aria-label={`${PROFIT_PL_SUMMARY_ROW_LABELS.totalCost} 매장별 내역 ${allStoresCostExpanded ? "접기" : "펼치기"}`}
                              onClick={() => {
                                setAllStoresCostExpanded((open) => !open);
                              }}
                              className="inline-flex items-center gap-1.5 text-left font-normal text-rsvd-text"
                            >
                              {PROFIT_PL_SUMMARY_ROW_LABELS.totalCost}
                              <AllStoresFoldTriangle
                                expanded={allStoresCostExpanded}
                              />
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                            {formatProfitPlSignedWonDisplay(
                              allStoresSummary.totalCost,
                            )}
                          </td>
                        </tr>
                        {allStoresCostExpanded
                          ? allStoresSummary.costRows.map((row) => (
                              <tr
                                key={`cost-${row.spaceId}`}
                                className="border-b border-rsvd-border"
                              >
                                <td className="px-3 py-2.5 pl-6 text-left font-normal text-rsvd-text-muted">
                                  {formatProfitPlStoreDetailLabel(
                                    row.storeName,
                                    row.sharePercentLabel,
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text-muted">
                                  {formatProfitPlSignedWonDisplay(row.amount)}
                                </td>
                              </tr>
                            ))
                          : null}
                        <tr className="border-b border-rsvd-border bg-rsvd-bg font-medium text-rsvd-text">
                          <td className="px-3 py-2.5 text-left">
                            <button
                              type="button"
                              aria-expanded={allStoresProfitExpanded}
                              aria-label={`${PROFIT_PL_SUMMARY_ROW_LABELS.simpleProfit} 매장별 내역 ${allStoresProfitExpanded ? "접기" : "펼치기"}`}
                              onClick={() => {
                                setAllStoresProfitExpanded((open) => !open);
                              }}
                              className="inline-flex items-center gap-1.5 text-left font-medium text-rsvd-text"
                            >
                              {PROFIT_PL_SUMMARY_ROW_LABELS.simpleProfit}
                              <AllStoresFoldTriangle
                                expanded={allStoresProfitExpanded}
                              />
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatProfitPlSignedWonDisplay(
                              allStoresSummary.simpleProfit,
                            )}
                          </td>
                        </tr>
                        {allStoresProfitExpanded
                          ? allStoresSummary.profitRows.map((row) => (
                              <tr
                                key={`profit-${row.spaceId}`}
                                className="border-b border-rsvd-border last:border-b-0"
                              >
                                <td className="px-3 py-2.5 pl-6 text-left font-normal text-rsvd-text-muted">
                                  {formatProfitPlStoreDetailLabel(
                                    row.storeName,
                                    row.sharePercentLabel,
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text-muted">
                                  {formatProfitPlSignedWonDisplay(row.amount)}
                                </td>
                              </tr>
                            ))
                          : null}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
              <div className="mt-[22px] flex flex-col gap-1 text-xs leading-relaxed text-rsvd-text-muted">
                {PROFIT_PL_COST_TABLE_DISCLAIMERS.map((line) => (
                  <p key={line}>· {line}</p>
                ))}
              </div>
              <div className="flex items-center gap-4 pb-[5px] pt-10">
                <button
                  type="button"
                  onClick={openOutsideTransferDetail}
                  className="px-0 text-left text-xs font-normal text-rsvd-text-muted"
                >
                  {PROFIT_PL_OUTSIDE_TRANSFER_LINK_LABEL}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {salesModalOpen && selectedStore ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={formatProfitPlSalesModalTitle(
            selectedStore.name,
            selectedPeriodLabel,
          )}
          onClick={(event) => {
            if (event.target === event.currentTarget && !savingSales) {
              setSalesModalOpen(false);
            }
          }}
        >
          <div className="flex w-full max-w-[360px] flex-col gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg">
            <p className="text-sm font-medium text-rsvd-text">
              {formatProfitPlSalesModalTitle(
                selectedStore.name,
                selectedPeriodLabel,
              )}
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoFocus
              value={salesInput}
              onChange={(event) => {
                const digits = sanitizeProfitCostAmountInput(event.target.value);
                setSalesError(null);
                setSalesInput(
                  digits ? formatProfitCostAmountDisplay(Number(digits)) : "",
                );
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void saveSales();
                }
              }}
              placeholder={PROFIT_PL_SALES_PLACEHOLDER}
              className={`${fieldInputClass()} tabular-nums`}
            />
            {salesError ? (
              <p className="text-xs text-rsvd-danger" role="alert">
                {salesError}
              </p>
            ) : null}
            <button
              type="button"
              disabled={savingSales}
              onClick={() => {
                void saveSales();
              }}
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {PROFIT_PL_SALES_SAVE_LABEL}
            </button>
          </div>
        </div>
      ) : null}

      {selectedStore && selectedAccount && accountDetail ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={formatProfitPlAccountDetailTitle(
            selectedStore.name,
            selectedPeriodLabel,
            selectedAccount,
          )}
        >
          <div className="flex max-h-[82dvh] w-full max-w-[448px] flex-col gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg">
            <p className="text-sm font-medium text-rsvd-text">
              {formatProfitPlAccountDetailTitle(
                selectedStore.name,
                selectedPeriodLabel,
                selectedAccount,
              )}
            </p>
            {accountDetail.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-rsvd-text-muted">
                {PROFIT_RESULT_EMPTY_MESSAGE}
              </p>
            ) : (
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-rsvd-border bg-rsvd-surface">
                {selectedAccount === PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER ? (
                  <table className="w-full table-fixed border-collapse text-xs text-rsvd-text">
                    <thead className="sticky top-0 bg-rsvd-bg">
                      <tr className="border-b border-rsvd-border text-rsvd-text-muted">
                        <th
                          scope="col"
                          className="w-1/2 px-3 py-2.5 text-left font-medium"
                        >
                          {PROFIT_PL_DETAIL_TABLE_HEADERS[0]}
                        </th>
                        <th
                          scope="col"
                          className="w-1/2 px-3 py-2.5 text-right font-medium"
                        >
                          {PROFIT_PL_DETAIL_TABLE_HEADERS[1]}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {accountDetail.rows.map((row) => (
                        <tr
                          key={row.name}
                          className="border-b border-rsvd-border last:border-b-0"
                        >
                          <td className="max-w-0 truncate px-3 py-2.5 text-left font-normal text-rsvd-text">
                            {row.name}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                            {formatProfitPlAmountOrMasked(
                              row.amountExclVat,
                              maskSelectedAccountDetail,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-rsvd-border bg-rsvd-bg font-medium text-rsvd-text">
                        <td className="px-3 py-2.5 text-left">
                          {PROFIT_PL_TOTAL_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatProfitPlAmountOrMasked(
                            accountDetail.totalExclVat,
                            maskSelectedAccountDetail,
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                ) : (
                  <table className="w-full border-collapse text-xs text-rsvd-text">
                    <thead className="sticky top-0 bg-rsvd-bg">
                      <tr className="border-b border-rsvd-border text-rsvd-text-muted">
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-left font-medium"
                        >
                          {PROFIT_PL_DETAIL_TABLE_HEADERS[0]}
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right font-medium"
                        >
                          {PROFIT_PL_DETAIL_TABLE_HEADERS[1]}
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right font-medium"
                        >
                          {PROFIT_PL_DETAIL_TABLE_HEADERS[2]}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {accountDetail.rows.map((row) => (
                        <tr
                          key={row.name}
                          className="border-b border-rsvd-border last:border-b-0"
                        >
                          <td className="max-w-0 truncate px-3 py-2.5 text-left font-normal text-rsvd-text">
                            {row.name}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text">
                            {formatProfitPlAmountOrMasked(
                              row.amountExclVat,
                              maskSelectedAccountDetail,
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-rsvd-text-muted">
                            {maskSelectedAccountDetail
                              ? PROFIT_COST_AMOUNT_MASKED_DISPLAY
                              : row.sharePercentLabel}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-rsvd-border bg-rsvd-bg font-medium text-rsvd-text">
                        <td className="px-3 py-2.5 text-left">
                          {PROFIT_PL_TOTAL_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatProfitPlAmountOrMasked(
                            accountDetail.totalExclVat,
                            maskSelectedAccountDetail,
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {maskSelectedAccountDetail
                            ? PROFIT_COST_AMOUNT_MASKED_DISPLAY
                            : accountDetail.totalExclVat > 0
                              ? "100.0%"
                              : ""}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedAccount(null);
              }}
              className="inline-flex h-11 w-full shrink-0 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
            >
              {PROFIT_COST_CONFIRM_LABEL}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
