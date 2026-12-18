"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  useChromeBodyNav,
  useEndChromeBodyNavWhen,
} from "@/components/layout/chrome-body-nav-context";
import {
  ProfitCostAuthorAvatar,
  ProfitCostPaymentMethodSymbol,
} from "@/components/profile/profit-cost-row-elements";
import { fetchProfileAvatarUrls } from "@/data/profile-avatar-client";
import type { AdminSpace } from "@/domain/admin-space";
import { normalizeEmail } from "@/domain/auth";
import {
  entryMatchesProfitCostListPeriodFilter,
  formatProfitCostAmountDisplay,
  formatProfitCostAppliedYyMm,
  formatProfitCostRegisteredYyMmDd,
  labelForProfitCostListPeriodFilter,
  listProfitCostListFilterMonthOptions,
  listProfitCostStoreOptions,
  resolveProfitDeskPeriodYm,
  PROFIT_COST_APPLIED_PERIOD_PREFIX,
  PROFIT_COST_DESK_BACK_LINK_LABEL,
  PROFIT_COST_REGISTERED_PERIOD_PREFIX,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  PROFIT_RESULT_EMPTY_MESSAGE,
  PROFIT_TAX_INVOICE_CHECK_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_FILTER_ARIA_LABEL,
  PROFIT_TAX_INVOICE_FILTER_BASIS_LABEL,
  PROFIT_TAX_INVOICE_TITLE,
  profitCostTaxTypeUsesStrikeThrough,
  sortProfitCostEntriesForList,
  type ProfitCostEntry,
  type ProfitCostListPeriodFilter,
  type ProfitCostStoreOption,
} from "@/domain/profit-management";
import {
  formatHometaxEvidenceUnmatchedPrimaryLine,
  formatProfitEvidenceAnalysisSummary,
  formatProfitEvidenceStatusLabel,
  listProfitEvidenceBizRegFills,
  PROFIT_EVIDENCE_UNMATCHED_EXCLUDE_LABEL,
  PROFIT_TAX_INVOICE_ANALYSIS_DISCLAIMER,
  sortProfitCostEntriesForEvidenceAnalysis,
  type ProfitCostEvidenceAnalysisResult,
  type ProfitEvidenceTone,
} from "@/domain/profit-tax-invoice";
import { routes } from "@/lib/routes";
import {
  getProfitSelectedPeriodYm,
  setProfitSelectedPeriodYm,
} from "@/lib/profit-selected-period";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

const FILTER_TRAILING_WIDTH_CLASS = "w-[8.125rem]";

const ProfitTaxInvoiceUploadModal = dynamic(
  () =>
    import("@/components/profile/profit-tax-invoice-upload-modal").then(
      (m) => m.ProfitTaxInvoiceUploadModal,
    ),
  { ssr: false },
);

function evidenceToneClassName(tone: ProfitEvidenceTone): string {
  switch (tone) {
    case "success":
      return "text-rsvd-success";
    case "warning":
      return "text-rsvd-brand";
    case "danger":
      return "text-rsvd-danger";
    case "muted":
    default:
      return "text-rsvd-text-muted";
  }
}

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

  const [entries, setEntries] = useState<ProfitCostEntry[]>([]);
  const [authorAvatarUrls, setAuthorAvatarUrls] = useState<
    Record<string, string>
  >({});

  const listFilterMonthOptions = useMemo(
    () => listProfitCostListFilterMonthOptions(),
    [],
  );

  const [listFilterOpen, setListFilterOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<ProfitCostEvidenceAnalysisResult | null>(null);
  const [listPeriodFilter, setListPeriodFilter] =
    useState<ProfitCostListPeriodFilter>(() => {
      const periodYm = resolveProfitDeskPeriodYm({
        sharedPeriodYm: getProfitSelectedPeriodYm(),
        monthOptions: listFilterMonthOptions,
        fallbackPeriodYm: listFilterMonthOptions[0]?.value,
      });
      return `month:${periodYm}`;
    });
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

  // Re-read shared YM on client mount (SSR has no sessionStorage).
  // Do not write fallback latest into shared — cost range filters stay intact
  // until the user explicitly picks a month here.
  useEffect(() => {
    const periodYm = resolveProfitDeskPeriodYm({
      sharedPeriodYm: getProfitSelectedPeriodYm(),
      monthOptions: listFilterMonthOptions,
      fallbackPeriodYm: listFilterMonthOptions[0]?.value,
    });
    setListPeriodFilter(`month:${periodYm}`);
  }, [listFilterMonthOptions]);

  // Leaving 증빙 desk clears in-progress analysis UI.
  useEffect(() => {
    return () => {
      setAnalysisResult(null);
      setUploadModalOpen(false);
    };
  }, []);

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

  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess || !selectedSpaceId) {
      return;
    }
    const spaceId = selectedSpaceId;
    const controller = new AbortController();
    async function loadEntries() {
      try {
        const response = await fetch(
          `/api/owner/profit-costs?spaceId=${encodeURIComponent(spaceId)}`,
          { credentials: "same-origin", signal: controller.signal },
        );
        const data = (await response.json()) as {
          ok: boolean;
          entries?: ProfitCostEntry[];
          error?: string;
        };
        if (controller.signal.aborted) {
          return;
        }
        if (!response.ok || !data.ok || !data.entries) {
          setError(data.error ?? "비용 목록을 불러오지 못했습니다.");
          return;
        }
        setError(null);
        setEntries(data.entries);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setError("비용 목록을 불러오지 못했습니다.");
        }
      }
    }
    void loadEntries();
    return () => {
      controller.abort();
    };
  }, [isReady, isLoggedIn, canAccess, selectedSpaceId]);

  useEffect(() => {
    const emails = [
      ...new Set(
        entries
          .map((row) => normalizeEmail(row.authorEmail))
          .filter((email) => email.includes("@")),
      ),
    ];
    if (emails.length === 0) {
      return;
    }
    let cancelled = false;
    void fetchProfileAvatarUrls(emails).then((urls) => {
      if (!cancelled) {
        setAuthorAvatarUrls(urls);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [entries]);

  const visibleEntries = useMemo(
    () =>
      selectedSpaceId == null
        ? []
        : sortProfitCostEntriesForList(
            entries.filter(
              (row) =>
                row.spaceId === selectedSpaceId &&
                entryMatchesProfitCostListPeriodFilter(
                  row.appliedPeriod,
                  listPeriodFilter,
                ),
            ),
          ),
    [entries, listPeriodFilter, selectedSpaceId],
  );

  const displayedEntries = useMemo(() => {
    if (!analysisResult) {
      return visibleEntries;
    }
    return sortProfitCostEntriesForEvidenceAnalysis(
      visibleEntries,
      analysisResult.byEntryId,
    );
  }, [analysisResult, visibleEntries]);

  const unusedEvidenceRecords = analysisResult?.unusedRecords ?? [];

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
                        setAnalysisResult(null);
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
          <div className="flex min-w-0 items-center gap-1.5">
            {analysisResult ? (
              <>
                <span className="min-w-0 truncate text-xs font-medium text-rsvd-text tabular-nums">
                  {formatProfitEvidenceAnalysisSummary(analysisResult)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUploadModalOpen(true);
                  }}
                  aria-label="증빙 자료 다시 분석"
                  title="증빙 자료 다시 분석"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-rsvd-text-muted transition hover:bg-rsvd-bg hover:text-rsvd-text"
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  >
                    <path d="M13.25 8a5.25 5.25 0 1 1-1.35-3.52" />
                    <path d="M13.25 2.75v2.75h-2.75" />
                  </svg>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setUploadModalOpen(true);
                }}
                className="inline-flex h-[2.375rem] shrink-0 items-center justify-center whitespace-nowrap text-sm font-medium text-rsvd-text underline underline-offset-2"
              >
                {PROFIT_TAX_INVOICE_CHECK_BUTTON_LABEL}
              </button>
            )}
          </div>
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
                            setProfitSelectedPeriodYm(option.value);
                            setListFilterOpen(false);
                            setAnalysisResult(null);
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
          {displayedEntries.length === 0 ? (
            <p
              className="mt-4 px-4 text-sm text-rsvd-disabled-bg"
              role="status"
              aria-live="polite"
            >
              {PROFIT_RESULT_EMPTY_MESSAGE}
            </p>
          ) : (
            <ul
              className="mt-4 flex flex-col gap-3 px-4"
              aria-label="분석 대상 비용"
            >
              {displayedEntries.map((entry) => {
                const analysisItem = analysisResult?.byEntryId[entry.id] ?? null;
                return (
                  <li
                    key={entry.id}
                    className="flex min-w-0 flex-nowrap items-center gap-2 text-sm text-rsvd-text"
                  >
                    <div className="min-w-0 flex-1 text-left">
                      <span className="flex min-w-0 items-baseline gap-[7px] font-medium text-rsvd-text">
                        <span className="min-w-0 truncate">{entry.name}</span>
                        <span className="shrink-0 tabular-nums">
                          ₩{formatProfitCostAmountDisplay(entry.amount)}
                        </span>
                        <span
                          className={`shrink-0 text-xs font-normal text-rsvd-text-muted ${
                            profitCostTaxTypeUsesStrikeThrough(entry.taxType)
                              ? "line-through"
                              : ""
                          }`}
                        >
                          vat
                        </span>
                        <ProfitCostPaymentMethodSymbol
                          method={entry.paymentMethod}
                        />
                      </span>
                      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-rsvd-text-muted">
                        <span
                          className="inline-flex shrink-0"
                          aria-label={entry.authorNickname}
                        >
                          <ProfitCostAuthorAvatar
                            email={entry.authorEmail}
                            nickname={entry.authorNickname}
                            avatarUrl={
                              authorAvatarUrls[
                                normalizeEmail(entry.authorEmail)
                              ] || null
                            }
                          />
                        </span>
                        <span className="min-w-0 truncate">
                          <span>
                            {PROFIT_COST_APPLIED_PERIOD_PREFIX}
                            <span className="tabular-nums">
                              {formatProfitCostAppliedYyMm(entry.appliedPeriod)}
                            </span>
                          </span>
                          <span> | </span>
                          <span>
                            {PROFIT_COST_REGISTERED_PERIOD_PREFIX}
                            <span className="tabular-nums">
                              {formatProfitCostRegisteredYyMmDd(entry.stampedAt)}
                            </span>
                          </span>
                        </span>
                      </span>
                    </div>
                    {analysisItem ? (
                      <span
                        className={`max-w-[9.5rem] shrink-0 text-right text-xs font-medium leading-snug ${evidenceToneClassName(
                          analysisItem.tone,
                        )}`}
                      >
                        {formatProfitEvidenceStatusLabel(analysisItem)}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {analysisResult && unusedEvidenceRecords.length > 0 ? (
            <>
              <hr
                className="m-0 mt-4 w-full border-0 border-t border-rsvd-border"
                aria-hidden="true"
              />
              <ul
                className="mt-4 flex flex-col gap-3 px-4"
                aria-label="매칭되지 않은 증빙 자료"
              >
                {unusedEvidenceRecords.map((record) => (
                  <li
                    key={record.id}
                    className="flex min-w-0 flex-nowrap items-center gap-2 text-sm text-rsvd-text"
                  >
                    <div className="min-w-0 flex-1 text-left">
                      <span className="block min-w-0 truncate font-medium text-rsvd-text">
                        {formatHometaxEvidenceUnmatchedPrimaryLine(record)}
                      </span>
                      <span className="mt-0.5 block tabular-nums text-xs text-rsvd-text-muted">
                        {record.appliedPeriod}
                      </span>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-right text-xs font-medium text-rsvd-text-muted">
                      {PROFIT_EVIDENCE_UNMATCHED_EXCLUDE_LABEL}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {analysisResult ? (
            <>
              <hr
                className="m-0 mt-4 w-full border-0 border-t border-rsvd-border"
                aria-hidden="true"
              />
              <p className="mt-3 px-4 text-xs leading-relaxed text-rsvd-text-muted">
                {PROFIT_TAX_INVOICE_ANALYSIS_DISCLAIMER}
              </p>
            </>
          ) : null}
        </div>
      </div>

      {uploadModalOpen ? (
        <ProfitTaxInvoiceUploadModal
          open={uploadModalOpen}
          entries={visibleEntries}
          targetPeriod={
            listPeriodFilter.startsWith("month:")
              ? listPeriodFilter.slice("month:".length)
              : undefined
          }
          onClose={() => {
            setUploadModalOpen(false);
          }}
          onAnalysisComplete={(result) => {
            setAnalysisResult(result);
            const fills = listProfitEvidenceBizRegFills(visibleEntries, result);
            if (fills.length === 0) {
              return;
            }
            void (async () => {
              const updatedById = new Map<string, ProfitCostEntry>();
              await Promise.all(
                fills.map(async (fill) => {
                  try {
                    const response = await fetch("/api/owner/profit-costs", {
                      method: "PATCH",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        id: fill.entryId,
                        spaceId: fill.spaceId,
                        businessRegistrationNumber:
                          fill.businessRegistrationNumber,
                      }),
                    });
                    const data = (await response.json()) as {
                      ok?: boolean;
                      entry?: ProfitCostEntry;
                    };
                    if (response.ok && data.ok && data.entry) {
                      updatedById.set(data.entry.id, data.entry);
                    }
                  } catch {
                    // Keep analysis result even if a bizreg backfill fails.
                  }
                }),
              );
              if (updatedById.size === 0) {
                return;
              }
              setEntries((current) =>
                current.map((row) => updatedById.get(row.id) ?? row),
              );
            })();
          }}
        />
      ) : null}
    </div>
  );
}
