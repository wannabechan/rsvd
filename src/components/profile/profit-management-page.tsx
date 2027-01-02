"use client";

import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  useChromeBodyNav,
  useEndChromeBodyNavWhen,
} from "@/components/layout/chrome-body-nav-context";
import { IconRefresh, IconSearch } from "@/components/admin/admin-icons";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  ProfitCostAuthorAvatar,
  ProfitCostComboChevron,
  ProfitCostPaymentMethodSymbol,
} from "@/components/profile/profit-cost-row-elements";
import { fetchProfileAvatarUrls } from "@/data/profile-avatar-client";
import type { AdminSpace } from "@/domain/admin-space";
import { normalizeEmail } from "@/domain/auth";
import {
  formatProfitCostAppliedYyMm,
  formatProfitCostRegisteredYyMmDd,
  formatProfitCostStamp,
  labelForProfitCostPeriod,
  countProfitCostsPaidAndTotalForStorePeriod,
  entryMatchesProfitCostListPeriodFilter,
  formatProfitCostAmountDisplay,
  formatProfitCostEntryListAmountDisplay,
  formatProfitCostListPurchaseOptionSuffix,
  formatProfitCostFormHeader,
  formatProfitPlSalesDisplay,
  summarizeProfitCostListAmounts,
  formatProfitCostNameMatchUnifyLabel,
  formatProfitCostStoreChipLabel,
  labelForProfitCostListPeriodFilter,
  profitCostNameMatchMessageParts,
  listProfitCostListFilterMonthOptions,
  listProfitCostPeriodOptions,
  listProfitCostStoreOptions,
  monthYmFromProfitCostListPeriodFilter,
  nextProfitSelectedSpaceId,
  profitCostNameMatchesSearchQuery,
  profitCostListPeriodFilterFromSharedYm,
  resolveProfitSelectedSpaceId,
  missingProfitCostRequiredFields,
  normalizeProfitCostNameForStorage,
  normalizePurchaseLink,
  normalizePurchaseOption,
  parseProfitCostAmount,
  purchaseInfoHttpHref,
  PROFIT_COST_ACCOUNT_CHECKING_LABEL,
  PROFIT_COST_ACCOUNT_GROUPS,
  PROFIT_COST_ACCOUNT_PLACEHOLDER,
  PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS,
  PROFIT_COST_ADD_ARIA_LABEL,
  PROFIT_COST_BULK_ADD_ARIA_LABEL,
  PROFIT_COST_BULK_ADD_LABEL,
  PROFIT_COST_AMOUNT_PLACEHOLDER,
  PROFIT_COST_APPLIED_PERIOD_PREFIX,
  PROFIT_COST_BIZ_REG_HELPER_TEXT,
  PROFIT_COST_BIZ_REG_PLACEHOLDER,
  PROFIT_COST_BIZ_REG_SUGGEST_TIMEOUT_MS,
  PROFIT_COST_CANCEL_LABEL,
  PROFIT_COST_CART_ARIA_LABEL,
  PROFIT_COST_CONFIRM_LABEL,
  PROFIT_COST_DELETE_CONFIRM_MESSAGE,
  PROFIT_COST_DELETE_LABEL,
  PROFIT_COST_EDIT_DONE_LABEL,
  matchesOwnerEmailConfirmation,
  PROFIT_COST_REGISTERED_PERIOD_PREFIX,
  PROFIT_COST_LINK_PLACEHOLDER,
  PROFIT_COST_OPTION_PLACEHOLDER,
  PROFIT_COST_LIST_FILTER_ARIA_LABEL,
  PROFIT_COST_LIST_FILTER_BASIS_LABEL,
  PROFIT_COST_LIST_FILTER_FROM_1Y_LABEL,
  PROFIT_COST_LIST_FILTER_FROM_3M_LABEL,
  PROFIT_COST_LIST_PERIOD_FILTER_DEFAULT,
  PROFIT_COST_NAME_MATCH_DISTINCT_LABEL,
  PROFIT_COST_NAME_MAX_LENGTH,
  PROFIT_COST_NAME_PLACEHOLDER,
  PROFIT_COST_NOT_OWN_ENTRY_FLASH_MS,
  PROFIT_COST_NOT_OWN_ENTRY_MESSAGE,
  isProfitCostEntryOwnedByEmail,
  shouldLockOthersUnpaidProfitCostPurchaseInfo,
  shouldLockPaidProfitCostName,
  shouldLockPaidProfitCostPurchaseOption,
  normalizeProfitCostBusinessRegistrationNumber,
  PROFIT_COST_BIZ_REG_MAX_DIGITS,
  PROFIT_COST_PURCHASE_LINK_MAX_LENGTH,
  PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH,
  PROFIT_COST_PAID_METHOD_MODAL_MESSAGE,
  PROFIT_COST_PAID_PAYMENT_METHOD_OPTIONS,
  PROFIT_COST_PAYMENT_METHOD_OPTIONS,
  PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER,
  PROFIT_COST_PAYMENT_TOGGLE_ARIA_LABEL,
  PROFIT_COST_PAYMENT_TOGGLE_LABEL,
  isProfitCostPaymentRequestMethod,
  PROFIT_COST_PERIOD_PLACEHOLDER,
  PROFIT_COST_REGISTER_SUBMIT_LABEL,
  PROFIT_COST_REGISTER_TITLE,
  PROFIT_COST_SEARCH_ARIA_LABEL,
  PROFIT_COST_SEARCH_CLEAR_ARIA_LABEL,
  PROFIT_COST_SEARCH_EMPTY_MESSAGE,
  PROFIT_SIMPLE_PL_LINK_LABEL,
  PROFIT_TAX_INVOICE_LINK_LABEL,
  paymentCompletedFromPaymentMethod,
  shouldOwnerMarkUnpaidProfitCostPaidOnSave,
  profitCostTaxTypeUsesStrikeThrough,
  PROFIT_COST_SELECT_STORE_MESSAGE,
  PROFIT_COST_STORES_EMPTY_MESSAGE,
  PROFIT_RESULT_EMPTY_MESSAGE,
  PROFIT_COST_TAX_OPTIONS,
  PROFIT_COST_TAX_PLACEHOLDER,
  PROFIT_COST_TAX_SUGGEST_TIMEOUT_MS,
  PROFIT_COST_UNPAID_CONFIRM_MESSAGE,
  PROFIT_COST_UNPAID_EMAIL_MISMATCH_MESSAGE,
  PROFIT_COST_UNPAID_EMAIL_PLACEHOLDER,
  registrationPeriodFromStamp,
  sanitizeProfitCostAmountInput,
  sortProfitCostEntriesForList,
  type ProfitCostEntry,
  type ProfitCostListPeriodFilter,
  type ProfitCostPaidPaymentMethod,
  type ProfitCostPaymentMethod,
  type ProfitCostRequiredField,
  type ProfitCostStoreOption,
  type ProfitCostTaxType,
} from "@/domain/profit-management";
import { routes } from "@/lib/routes";
import {
  clearProfitSelectedPeriodYm,
  getProfitSelectedPeriodYm,
  setProfitSelectedPeriodYm,
} from "@/lib/profit-selected-period";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

import {
  CANCEL_BTN_CLASS,
  CONFIRM_BTN_CLASS,
  emptyDraft,
  emptyRequiredHints,
  fieldInputClass,
  FittingNameMatchUnifyLabel,
  PROFIT_COST_LIST_TRAILING_WIDTH_CLASS,
  ProfitCostAddIcon,
  ProfitCostCartIcon,
  requiredHintsFromMissing,
  type CreateSubmitBusy,
  type DraftState,
  type NameMatchModalState,
} from "@/components/profile/profit-management-parts";

// Bulk import panel (with xlsx parsing) is only opened on demand.
const ProfitCostBulkPanel = dynamic(
  () =>
    import("@/components/profile/profit-cost-bulk-panel").then(
      (mod) => mod.ProfitCostBulkPanel,
    ),
  { ssr: false },
);

/** 손익관리 desk — owner cost register; staff stays empty. */
export function ProfitManagementPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { isChromeBodyLoading, pendingHref, beginChromeBodyNav } =
    useChromeBodyNav();
  const { isReady, isLoggedIn, user } = useAuth();
  const canAccess = Boolean(user?.hasProfitManagement);
  const isOwnerDesk = Boolean(user?.ownerVerified);
  const isStaffDesk = canAccess && !isOwnerDesk;
  const [loadingStores, setLoadingStores] = useState(false);
  const [stores, setStores] = useState<ProfitCostStoreOption[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [requiredHints, setRequiredHints] = useState(emptyRequiredHints);
  const [entries, setEntries] = useState<ProfitCostEntry[]>([]);
  const [costNameSearchQuery, setCostNameSearchQuery] = useState("");
  /** Per-store cost rows for chip (x/y) — loaded for every desk store. */
  const [chipEntriesBySpaceId, setChipEntriesBySpaceId] = useState<
    Record<string, ProfitCostEntry[]>
  >({});
  const [authorAvatarUrls, setAuthorAvatarUrls] = useState<
    Record<string, string>
  >({});
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createSubmitBusy, setCreateSubmitBusy] =
    useState<CreateSubmitBusy>(null);
  const [nameMatchModal, setNameMatchModal] =
    useState<NameMatchModalState | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountChecking, setAccountChecking] = useState(false);
  const [paymentMethodOpen, setPaymentMethodOpen] = useState(false);
  const [taxOpen, setTaxOpen] = useState(false);
  const [taxChecking, setTaxChecking] = useState(false);
  const [bizRegChecking, setBizRegChecking] = useState(false);
  const [amountFocused, setAmountFocused] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [listFilterOpen, setListFilterOpen] = useState(false);
  const listFilterMonthOptions = useMemo(
    () => listProfitCostListFilterMonthOptions(),
    [],
  );
  const [listPeriodFilter, setListPeriodFilter] =
    useState<ProfitCostListPeriodFilter>(
      () =>
        profitCostListPeriodFilterFromSharedYm(
          getProfitSelectedPeriodYm(),
          listProfitCostListFilterMonthOptions(),
        ) ?? PROFIT_COST_LIST_PERIOD_FILTER_DEFAULT,
    );
  const [selectStoreHint, setSelectStoreHint] = useState(false);
  const [notOwnFlashEntryId, setNotOwnFlashEntryId] = useState<string | null>(
    null,
  );
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [unpaidConfirmEntry, setUnpaidConfirmEntry] =
    useState<ProfitCostEntry | null>(null);
  const [unpaidConfirmEmail, setUnpaidConfirmEmail] = useState("");
  const [unpaidConfirmEmailError, setUnpaidConfirmEmailError] = useState(false);
  const unpaidEmailInputRef = useRef<HTMLInputElement | null>(null);
  const [paidMethodConfirmEntry, setPaidMethodConfirmEntry] =
    useState<ProfitCostEntry | null>(null);
  const accountListId = useId();
  const paymentMethodListId = useId();
  const taxListId = useId();
  const periodListId = useId();
  const listFilterListId = useId();
  const formSectionRef = useRef<HTMLDivElement | null>(null);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);
  const paymentMethodWrapRef = useRef<HTMLDivElement | null>(null);
  const taxWrapRef = useRef<HTMLDivElement | null>(null);
  const periodWrapRef = useRef<HTMLDivElement | null>(null);
  const listFilterWrapRef = useRef<HTMLDivElement | null>(null);
  const accountSuggestAbortRef = useRef<AbortController | null>(null);
  const taxSuggestAbortRef = useRef<AbortController | null>(null);
  const bizRegSuggestAbortRef = useRef<AbortController | null>(null);
  const nameMatchAbortRef = useRef<AbortController | null>(null);
  const submitAbortRef = useRef<AbortController | null>(null);
  const selectStoreHintTimerRef = useRef<number | null>(null);
  const notOwnFlashTimerRef = useRef<number | null>(null);
  const shouldRevealFormRef = useRef(false);
  const [entriesReloadToken, setEntriesReloadToken] = useState(0);

  useEndChromeBodyNavWhen(
    Boolean(
      isReady && isLoggedIn && canAccess && !loadingStores && !loadingEntries,
    ),
  );

  function clearSelectStoreHintTimer() {
    if (selectStoreHintTimerRef.current != null) {
      window.clearTimeout(selectStoreHintTimerRef.current);
      selectStoreHintTimerRef.current = null;
    }
  }

  function clearNotOwnFlashTimer() {
    if (notOwnFlashTimerRef.current != null) {
      window.clearTimeout(notOwnFlashTimerRef.current);
      notOwnFlashTimerRef.current = null;
    }
  }

  /** Drop unsaved draft/modals; keep only server-saved list after reload. */
  function discardUnsavedCostProgress(options?: { reloadEntries?: boolean }) {
    clearSelectStoreHintTimer();
    accountSuggestAbortRef.current?.abort();
    accountSuggestAbortRef.current = null;
    taxSuggestAbortRef.current?.abort();
    taxSuggestAbortRef.current = null;
    bizRegSuggestAbortRef.current?.abort();
    bizRegSuggestAbortRef.current = null;
    nameMatchAbortRef.current?.abort();
    nameMatchAbortRef.current = null;
    submitAbortRef.current?.abort();
    submitAbortRef.current = null;
    setAccountChecking(false);
    setTaxChecking(false);
    setBizRegChecking(false);
    setFormOpen(false);
    setBulkOpen(false);
    setDraft(null);
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setAccountOpen(false);
    setPaymentMethodOpen(false);
    setTaxOpen(false);
    setPeriodOpen(false);
    setListFilterOpen(false);
    setAmountFocused(false);
    setDeleteConfirmOpen(false);
    setUnpaidConfirmEntry(null);
    setUnpaidConfirmEmail("");
    setUnpaidConfirmEmailError(false);
    setPaidMethodConfirmEntry(null);
    setNameMatchModal(null);
    setCreateSubmitBusy(null);
    setSaving(false);
    setSelectStoreHint(false);
    clearNotOwnFlashTimer();
    setNotOwnFlashEntryId(null);
    if (options?.reloadEntries) {
      setEntriesReloadToken((token) => token + 1);
    }
  }

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
      return;
    }
    if (!user?.hasProfitManagement) {
      router.replace(routes.profileCalendar);
    }
  }, [isReady, isLoggedIn, user?.hasProfitManagement, router]);

  // Apply shared month written by 증빙/간이손익 (client session; not SSR).
  useEffect(() => {
    const fromShared = profitCostListPeriodFilterFromSharedYm(
      getProfitSelectedPeriodYm(),
      listFilterMonthOptions,
    );
    if (fromShared) {
      setListPeriodFilter(fromShared);
    }
  }, [listFilterMonthOptions]);

  function syncSharedPeriodFromCostListFilter(
    filter: ProfitCostListPeriodFilter,
  ) {
    const monthYm = monthYmFromProfitCostListPeriodFilter(filter);
    if (monthYm) {
      setProfitSelectedPeriodYm(monthYm);
      return;
    }
    clearProfitSelectedPeriodYm();
  }

  // Leaving this desk (chrome nav / route change): discard in-progress input.
  useEffect(() => {
    const leavingViaChrome =
      isChromeBodyLoading &&
      Boolean(pendingHref) &&
      pendingHref !== routes.profileProfit;
    const leftRoute = pathname !== routes.profileProfit;
    if (!leavingViaChrome && !leftRoute) {
      return;
    }
    discardUnsavedCostProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional leave trigger
  }, [isChromeBodyLoading, pendingHref, pathname]);

  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) {
        return;
      }
      // bfcache restore: drop draft and re-sync to last saved costs.
      discardUnsavedCostProgress({ reloadEntries: true });
    }
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      clearSelectStoreHintTimer();
      accountSuggestAbortRef.current?.abort();
      taxSuggestAbortRef.current?.abort();
      bizRegSuggestAbortRef.current?.abort();
      nameMatchAbortRef.current?.abort();
      submitAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount/unmount only
  }, []);

  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess) {
      return;
    }
    const controller = new AbortController();
    async function load() {
      setLoadingStores(true);
      setError(null);
      try {
        if (isOwnerDesk) {
          const response = await fetch("/api/owner/spaces", {
            credentials: "same-origin",
            signal: controller.signal,
          });
          const data = (await response.json()) as {
            ok: boolean;
            spaces?: AdminSpace[];
            error?: string;
          };
          if (controller.signal.aborted) {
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
          const resolved = resolveProfitSelectedSpaceId({
            storeIds: next.map((row) => row.id),
            preferredId: getProfitSelectedSpaceId(),
          });
          setSelectedSpaceId(resolved);
          setProfitSelectedSpaceId(resolved);
          setLoadingStores(false);
          return;
        }
        const response = await fetch("/api/staff/profit-spaces", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          ok: boolean;
          spaces?: ProfitCostStoreOption[];
          error?: string;
        };
        if (controller.signal.aborted) {
          return;
        }
        if (!response.ok || !data.ok || !data.spaces) {
          setError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setStores([]);
          setLoadingStores(false);
          return;
        }
        const next = data.spaces;
        setStores(next);
        const resolved = resolveProfitSelectedSpaceId({
          storeIds: next.map((row) => row.id),
          preferredId: getProfitSelectedSpaceId(),
        });
        setSelectedSpaceId(resolved);
        setProfitSelectedSpaceId(resolved);
        setLoadingStores(false);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setError("매장 정보를 불러오지 못했습니다.");
          setStores([]);
          setLoadingStores(false);
        }
      }
    }
    void load();
    return () => {
      controller.abort();
    };
  }, [isReady, isLoggedIn, canAccess, isOwnerDesk]);

  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess || !selectedSpaceId) {
      setLoadingEntries(false);
      return;
    }
    const spaceId = selectedSpaceId;
    const controller = new AbortController();
    async function loadEntries() {
      setLoadingEntries(true);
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
          setLoadingEntries(false);
          return;
        }
        setError(null);
        // Keep only the active store list — drop cross-store cache bloat.
        setEntries(data.entries);
        setLoadingEntries(false);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setError("비용 목록을 불러오지 못했습니다.");
          setLoadingEntries(false);
        }
      }
    }
    void loadEntries();
    return () => {
      controller.abort();
    };
  }, [
    isReady,
    isLoggedIn,
    canAccess,
    selectedSpaceId,
    entriesReloadToken,
  ]);

  // Prefetch every desk store's costs so chips show (x/y) without selection.
  useEffect(() => {
    if (!isReady || !isLoggedIn || !canAccess || stores.length === 0) {
      return;
    }
    const spaceIds = stores.map((store) => store.id);
    const controller = new AbortController();
    async function loadChipEntries() {
      const results = await Promise.all(
        spaceIds.map(async (spaceId) => {
          try {
            const response = await fetch(
              `/api/owner/profit-costs?spaceId=${encodeURIComponent(spaceId)}`,
              { credentials: "same-origin", signal: controller.signal },
            );
            const data = (await response.json()) as {
              ok?: boolean;
              entries?: ProfitCostEntry[];
            };
            if (!response.ok || !data.ok || !Array.isArray(data.entries)) {
              return { spaceId, entries: [] as ProfitCostEntry[] };
            }
            return { spaceId, entries: data.entries };
          } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") {
              throw error;
            }
            return { spaceId, entries: [] as ProfitCostEntry[] };
          }
        }),
      );
      if (controller.signal.aborted) {
        return;
      }
      const next: Record<string, ProfitCostEntry[]> = {};
      for (const row of results) {
        next[row.spaceId] = row.entries;
      }
      setChipEntriesBySpaceId(next);
    }
    void loadChipEntries().catch((error) => {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
    });
    return () => {
      controller.abort();
    };
  }, [isReady, isLoggedIn, canAccess, stores, entriesReloadToken]);

  // Keep selected store's chip counts in sync with list mutations.
  useEffect(() => {
    if (!selectedSpaceId || loadingEntries) {
      return;
    }
    setChipEntriesBySpaceId((current) => ({
      ...current,
      [selectedSpaceId]: entries,
    }));
  }, [selectedSpaceId, entries, loadingEntries]);

  useEffect(() => {
    return () => {
      clearNotOwnFlashTimer();
    };
  }, []);

  const authorEmailKey = useMemo(
    () =>
      [
        ...new Set(
          entries
            .map((row) => normalizeEmail(row.authorEmail))
            .filter((email) => email.includes("@")),
        ),
      ]
        .sort()
        .join("|"),
    [entries],
  );

  useEffect(() => {
    if (!authorEmailKey) {
      setAuthorAvatarUrls({});
      return;
    }
    const emails = authorEmailKey.split("|");
    const controller = new AbortController();
    void fetchProfileAvatarUrls(emails, { signal: controller.signal }).then(
      (urls) => {
        if (!controller.signal.aborted) {
          setAuthorAvatarUrls(urls);
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [authorEmailKey]);

  useEffect(() => {
    if (
      !accountOpen &&
      !paymentMethodOpen &&
      !taxOpen &&
      !periodOpen &&
      !listFilterOpen
    ) {
      return;
    }
    function onPointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (
        accountOpen &&
        accountWrapRef.current &&
        !accountWrapRef.current.contains(target)
      ) {
        setAccountOpen(false);
      }
      if (
        paymentMethodOpen &&
        paymentMethodWrapRef.current &&
        !paymentMethodWrapRef.current.contains(target)
      ) {
        setPaymentMethodOpen(false);
      }
      if (
        taxOpen &&
        taxWrapRef.current &&
        !taxWrapRef.current.contains(target)
      ) {
        setTaxOpen(false);
      }
      if (
        periodOpen &&
        periodWrapRef.current &&
        !periodWrapRef.current.contains(target)
      ) {
        setPeriodOpen(false);
      }
      if (
        listFilterOpen &&
        listFilterWrapRef.current &&
        !listFilterWrapRef.current.contains(target)
      ) {
        setListFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [accountOpen, paymentMethodOpen, taxOpen, periodOpen, listFilterOpen]);

  useLayoutEffect(() => {
    if (!shouldRevealFormRef.current || !formOpen || !draft) {
      return;
    }
    shouldRevealFormRef.current = false;
    formSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [formOpen, draft]);

  const selectedStore =
    selectedSpaceId == null
      ? null
      : (stores.find((row) => row.id === selectedSpaceId) ?? null);

  /** Staff-desk store with role=staff only (not supervisor). */
  const isStaffOnlySelectedStore =
    isStaffDesk && selectedStore?.staffRole !== "supervisor";
  /** Owner desk, or supervisor on the selected staff-desk store. */
  const canUseBulkCost =
    isOwnerDesk ||
    (isStaffDesk && selectedStore?.staffRole === "supervisor");

  const selectedSpaceEntries = useMemo(
    () =>
      selectedSpaceId == null
        ? []
        : entries.filter((row) => row.spaceId === selectedSpaceId),
    [entries, selectedSpaceId],
  );

  const periodVisibleEntries = useMemo(
    () =>
      selectedSpaceId == null
        ? []
        : sortProfitCostEntriesForList(
            selectedSpaceEntries.filter((row) =>
              entryMatchesProfitCostListPeriodFilter(
                row.appliedPeriod,
                listPeriodFilter,
              ),
            ),
          ),
    [listPeriodFilter, selectedSpaceEntries, selectedSpaceId],
  );

  const visibleEntries = useMemo(
    () =>
      periodVisibleEntries.filter((row) =>
        profitCostNameMatchesSearchQuery(row.name, costNameSearchQuery),
      ),
    [costNameSearchQuery, periodVisibleEntries],
  );

  const visibleListAmountSummary = useMemo(
    () => summarizeProfitCostListAmounts(periodVisibleEntries),
    [periodVisibleEntries],
  );

  const costNameSearchActive = Boolean(costNameSearchQuery.trim());

  /**
   * Paid entries: staff view-only. Owner may still edit name / amount / tax /
   * payment method (no 결제요청) / account / purchase option.
   */
  function areFormFieldsLocked(): boolean {
    return Boolean(
      draft?.editingId && draft.paymentCompleted && !isOwnerDesk,
    );
  }

  /** Period / link / bizreg stay locked on paid rows for everyone. */
  function areImmutablePaidFieldsLocked(): boolean {
    return Boolean(draft?.editingId && draft.paymentCompleted);
  }

  function isCostNameLocked(): boolean {
    return shouldLockPaidProfitCostName({
      editing: Boolean(draft?.editingId),
      paymentCompleted: Boolean(draft?.paymentCompleted),
      viewerIsStoreOwner: isOwnerDesk,
    });
  }

  function isPaidPurchaseOptionLocked(): boolean {
    return shouldLockPaidProfitCostPurchaseOption({
      editing: Boolean(draft?.editingId),
      paymentCompleted: Boolean(draft?.paymentCompleted),
      viewerIsStoreOwner: isOwnerDesk,
    });
  }

  function isOwnerPaidPartialEdit(): boolean {
    return Boolean(isOwnerDesk && draft?.editingId && draft.paymentCompleted);
  }

  /** Paid rows lock purchase link; owner also cannot rewrite others' unpaid 결제요청 purchase info. */
  function isPurchaseLinkLocked(): boolean {
    if (areImmutablePaidFieldsLocked()) {
      return true;
    }
    if (!isOwnerDesk || !draft?.editingId) {
      return false;
    }
    return shouldLockOthersUnpaidProfitCostPurchaseInfo({
      paymentCompleted: draft.paymentCompleted,
      authorEmail: draft.authorEmail,
      viewerEmail: user?.email ?? "",
      viewerIsStoreOwner: true,
    });
  }

  /**
   * Owner may rewrite 구매 옵션 on paid rows. Others' unpaid 결제요청
   * purchase option stays locked for the owner.
   */
  function isPurchaseOptionLocked(): boolean {
    if (isPaidPurchaseOptionLocked()) {
      return true;
    }
    if (!isOwnerDesk || !draft?.editingId) {
      return false;
    }
    return shouldLockOthersUnpaidProfitCostPurchaseInfo({
      paymentCompleted: draft.paymentCompleted,
      authorEmail: draft.authorEmail,
      viewerEmail: user?.email ?? "",
      viewerIsStoreOwner: true,
    });
  }

  function openNewCostForm() {
    if (!selectedStore) {
      clearSelectStoreHintTimer();
      setSelectStoreHint(true);
      selectStoreHintTimerRef.current = window.setTimeout(() => {
        setSelectStoreHint(false);
        selectStoreHintTimerRef.current = null;
      }, 2000);
      return;
    }
    clearSelectStoreHintTimer();
    setSelectStoreHint(false);
    setBulkOpen(false);
    setFormOpen(true);
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setAccountOpen(false);
    setPaymentMethodOpen(false);
    setTaxOpen(false);
    setPeriodOpen(false);
    setAmountFocused(false);
    const next = emptyDraft(selectedStore.name, user?.nickname ?? "회원");
    if (isStaffOnlySelectedStore) {
      next.paymentMethod = "결제요청";
    }
    setDraft(next);
  }

  function openBulkCostPanel() {
    if (!canUseBulkCost) {
      return;
    }
    if (!selectedStore) {
      clearSelectStoreHintTimer();
      setSelectStoreHint(true);
      selectStoreHintTimerRef.current = window.setTimeout(() => {
        setSelectStoreHint(false);
        selectStoreHintTimerRef.current = null;
      }, 2000);
      return;
    }
    clearSelectStoreHintTimer();
    setSelectStoreHint(false);
    setFormOpen(false);
    setDraft(null);
    setBulkOpen(true);
  }

  function closeCostForm() {
    discardUnsavedCostProgress();
  }

  function rememberNameMatchChoice(
    costName: string,
    matchedName: string,
    same: boolean,
  ) {
    void fetch("/api/owner/profit-costs/suggest-name-match", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: costName, matchedName, same }),
    }).catch(() => {
      // Quiet: cache warm is best-effort.
    });
  }

  function clearRequiredHint(field: ProfitCostRequiredField) {
    setRequiredHints((current) =>
      current[field] ? { ...current, [field]: false } : current,
    );
  }

  function rememberAccountChoice(costName: string, account: string) {
    const name = normalizeProfitCostNameForStorage(costName);
    if (!name || !account) {
      return;
    }
    void fetch("/api/owner/profit-costs/suggest-account", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, account }),
    }).catch(() => {
      // Quiet: cache warm is best-effort.
    });
  }

  function rememberTaxChoice(costName: string, taxType: ProfitCostTaxType) {
    const name = normalizeProfitCostNameForStorage(costName);
    if (!name || !taxType) {
      return;
    }
    void fetch("/api/owner/profit-costs/suggest-tax", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, taxType }),
    }).catch(() => {
      // Quiet: cache warm is best-effort.
    });
  }

  function rememberBizRegChoice(
    costName: string,
    businessRegistrationNumber: string,
  ) {
    const name = normalizeProfitCostNameForStorage(costName);
    const digits = normalizeProfitCostBusinessRegistrationNumber(
      businessRegistrationNumber,
    );
    if (!name || !digits) {
      return;
    }
    void fetch("/api/owner/profit-costs/suggest-bizreg", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, businessRegistrationNumber: digits }),
    }).catch(() => {
      // Quiet: cache warm is best-effort.
    });
  }

  async function suggestBizRegForName() {
    if (areImmutablePaidFieldsLocked() || !draft || bizRegChecking) {
      return;
    }
    if (draft.businessRegistrationNumber.trim()) {
      return;
    }
    const costName = normalizeProfitCostNameForStorage(draft.name);
    if (!costName) {
      return;
    }

    setBizRegChecking(true);
    const controller = new AbortController();
    bizRegSuggestAbortRef.current?.abort();
    bizRegSuggestAbortRef.current = controller;
    const timer = window.setTimeout(() => {
      controller.abort();
    }, PROFIT_COST_BIZ_REG_SUGGEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/owner/profit-costs/suggest-bizreg", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: costName }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        ok?: boolean;
        businessRegistrationNumber?: string | null;
      };
      const suggested = normalizeProfitCostBusinessRegistrationNumber(
        typeof data.businessRegistrationNumber === "string"
          ? data.businessRegistrationNumber
          : "",
      );
      if (suggested) {
        setDraft((current) =>
          current && !current.businessRegistrationNumber.trim()
            ? { ...current, businessRegistrationNumber: suggested }
            : current,
        );
      }
    } catch {
      // Timeout / network: leave empty.
    } finally {
      window.clearTimeout(timer);
      if (bizRegSuggestAbortRef.current === controller) {
        bizRegSuggestAbortRef.current = null;
      }
      setBizRegChecking(false);
    }
  }

  async function openAccountCombo() {
    if (areFormFieldsLocked()) {
      return;
    }
    setPeriodOpen(false);
    setTaxOpen(false);
    if (accountOpen || accountChecking) {
      if (accountOpen) {
        setAccountOpen(false);
      }
      return;
    }
    if (!draft) {
      return;
    }
    if (draft.account.trim()) {
      setAccountOpen(true);
      return;
    }
    const costName = normalizeProfitCostNameForStorage(draft.name);
    if (!costName) {
      setAccountOpen(true);
      return;
    }

    setAccountChecking(true);
    const controller = new AbortController();
    accountSuggestAbortRef.current?.abort();
    accountSuggestAbortRef.current = controller;
    const timer = window.setTimeout(() => {
      controller.abort();
    }, PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/owner/profit-costs/suggest-account", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: costName }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        ok?: boolean;
        account?: string | null;
      };
      const suggested =
        typeof data.account === "string" ? data.account.trim() : "";
      if (suggested) {
        clearRequiredHint("account");
        setDraft((current) =>
          current && !current.account.trim()
            ? { ...current, account: suggested }
            : current,
        );
      }
    } catch {
      // Timeout / network: open without selection.
    } finally {
      window.clearTimeout(timer);
      if (accountSuggestAbortRef.current === controller) {
        accountSuggestAbortRef.current = null;
      }
      setAccountChecking(false);
      setAccountOpen(true);
    }
  }

  async function openTaxCombo() {
    if (areFormFieldsLocked()) {
      return;
    }
    setPeriodOpen(false);
    setAccountOpen(false);
    if (taxOpen || taxChecking) {
      if (taxOpen) {
        setTaxOpen(false);
      }
      return;
    }
    if (!draft) {
      return;
    }
    if (draft.taxType) {
      setTaxOpen(true);
      return;
    }
    const costName = normalizeProfitCostNameForStorage(draft.name);
    if (!costName) {
      setTaxOpen(true);
      return;
    }

    setTaxChecking(true);
    const controller = new AbortController();
    taxSuggestAbortRef.current?.abort();
    taxSuggestAbortRef.current = controller;
    const timer = window.setTimeout(() => {
      controller.abort();
    }, PROFIT_COST_TAX_SUGGEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/owner/profit-costs/suggest-tax", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: costName }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        ok?: boolean;
        taxType?: string | null;
      };
      const suggested =
        typeof data.taxType === "string" ? data.taxType.trim() : "";
      if (suggested === "과세" || suggested === "비과세") {
        clearRequiredHint("taxType");
        setDraft((current) =>
          current && !current.taxType
            ? { ...current, taxType: suggested }
            : current,
        );
      }
    } catch {
      // Timeout / network: open without selection.
    } finally {
      window.clearTimeout(timer);
      if (taxSuggestAbortRef.current === controller) {
        taxSuggestAbortRef.current = null;
      }
      setTaxChecking(false);
      setTaxOpen(true);
    }
  }

  function selectStore(spaceId: string) {
    const next = nextProfitSelectedSpaceId({
      selectedId: selectedSpaceId,
      spaceId,
      storeCount: stores.length,
      lockWhenSingle: true,
    });
    if (next !== selectedSpaceId) {
      discardUnsavedCostProgress();
    }
    setSelectedSpaceId(next);
    setProfitSelectedSpaceId(next);
  }

  function flashNotOwnEntry(entryId: string) {
    clearNotOwnFlashTimer();
    setNotOwnFlashEntryId(entryId);
    notOwnFlashTimerRef.current = window.setTimeout(() => {
      setNotOwnFlashEntryId(null);
      notOwnFlashTimerRef.current = null;
    }, PROFIT_COST_NOT_OWN_ENTRY_FLASH_MS);
  }

  function beginEdit(entry: ProfitCostEntry) {
    if (
      isStaffDesk &&
      !isProfitCostEntryOwnedByEmail(entry, user?.email ?? "")
    ) {
      flashNotOwnEntry(entry.id);
      return;
    }
    accountSuggestAbortRef.current?.abort();
    accountSuggestAbortRef.current = null;
    taxSuggestAbortRef.current?.abort();
    taxSuggestAbortRef.current = null;
    bizRegSuggestAbortRef.current?.abort();
    bizRegSuggestAbortRef.current = null;
    setAccountChecking(false);
    setTaxChecking(false);
    setBizRegChecking(false);
    clearNotOwnFlashTimer();
    setNotOwnFlashEntryId(null);
    shouldRevealFormRef.current = true;
    setBulkOpen(false);
    setFormOpen(true);
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setAccountOpen(false);
    setTaxOpen(false);
    setPaymentMethodOpen(false);
    setPeriodOpen(false);
    setAmountFocused(false);
    setDeleteConfirmOpen(false);
    setDraft({
      editingId: entry.id,
      stampedAt: entry.stampedAt,
      storeName: entry.storeName,
      authorNickname: entry.authorNickname,
      authorEmail: entry.authorEmail,
      name: entry.name,
      amount: String(entry.amount),
      taxType: entry.taxType,
      paymentMethod: isStaffOnlySelectedStore
        ? "결제요청"
        : entry.paymentMethod,
      account: entry.account,
      appliedPeriod: entry.appliedPeriod,
      businessRegistrationNumber: entry.businessRegistrationNumber || "",
      purchaseLink: entry.purchaseLink,
      purchaseOption: entry.purchaseOption,
      paymentCompleted: entry.paymentCompleted,
    });
  }

  function openPeriodCombo() {
    if (areImmutablePaidFieldsLocked()) {
      return;
    }
    setAccountOpen(false);
    setTaxOpen(false);
    setFormError(null);
    if (periodOpen) {
      setPeriodOpen(false);
      return;
    }
    // Only seed when empty — do not overwrite an existing choice / edit value.
    if (!draft?.appliedPeriod.trim()) {
      const registration = registrationPeriodFromStamp(draft?.stampedAt ?? "");
      if (registration) {
        clearRequiredHint("appliedPeriod");
        setDraft((current) =>
          current ? { ...current, appliedPeriod: registration } : current,
        );
      }
    }
    setPeriodOpen(true);
  }

  function finishCostFormSuccess() {
    setFormOpen(false);
    setDraft(null);
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setAccountOpen(false);
    setPaymentMethodOpen(false);
    setTaxOpen(false);
    setPeriodOpen(false);
    setAccountChecking(false);
    setTaxChecking(false);
    setBizRegChecking(false);
    setDeleteConfirmOpen(false);
    setNameMatchModal(null);
    setCreateSubmitBusy(null);
    setSaving(false);
  }

  async function createCostEntry(input: {
    name: string;
    paymentCompleted: boolean;
  }): Promise<boolean> {
    if (!selectedStore || !draft || !draft.taxType || !draft.paymentMethod) {
      return false;
    }
    const amount = parseProfitCostAmount(draft.amount);
    if (amount == null) {
      return false;
    }
    const link = normalizePurchaseLink(draft.purchaseLink) ?? "";
    const option = normalizePurchaseOption(draft.purchaseOption) ?? "";
    const businessRegistrationNumber =
      normalizeProfitCostBusinessRegistrationNumber(
        draft.businessRegistrationNumber,
      );
    submitAbortRef.current?.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;
    try {
      const response = await fetch("/api/owner/profit-costs", {
        method: "POST",
        credentials: "same-origin",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spaceId: selectedStore.id,
          stampedAt: draft.stampedAt,
          name: input.name,
          amount,
          taxType: draft.taxType,
          paymentMethod: draft.paymentMethod,
          account: draft.account,
          appliedPeriod: draft.appliedPeriod,
          businessRegistrationNumber,
          purchaseLink: link,
          purchaseOption: option,
          paymentCompleted: input.paymentCompleted,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        entry?: ProfitCostEntry;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.entry) {
        setFormError(data.error ?? "비용 등록에 실패했습니다.");
        return false;
      }
      setEntries((current) =>
        sortProfitCostEntriesForList([...current, data.entry!]),
      );
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return false;
      }
      throw error;
    } finally {
      if (submitAbortRef.current === controller) {
        submitAbortRef.current = null;
      }
    }
  }

  async function submitDraft(paymentCompleted?: boolean) {
    if (!selectedStore || !draft || saving) {
      return;
    }
    if (areFormFieldsLocked()) {
      return;
    }
    const ownerPaidPartial = isOwnerPaidPartialEdit();
    const purchaseLinkLocked = isPurchaseLinkLocked();
    const purchaseOptionLocked = isPurchaseOptionLocked();
    if (
      ownerPaidPartial &&
      isProfitCostPaymentRequestMethod(draft.paymentMethod)
    ) {
      setFormError("결제완료 건은 결제요청으로 바꿀 수 없습니다.");
      return;
    }
    const missing = missingProfitCostRequiredFields(draft);
    if (missing.length > 0) {
      setRequiredHints(requiredHintsFromMissing(missing));
      setFormError(null);
      return;
    }
    const name = normalizeProfitCostNameForStorage(draft.name);
    const amount = parseProfitCostAmount(draft.amount);
    if (amount == null || !draft.taxType || !draft.paymentMethod) {
      return;
    }
    // Create: classify from payment method.
    // Owner edit of unpaid 결제요청: paid method → 결제완료; 결제요청 stays unpaid.
    const resolvedPaymentCompleted =
      paymentCompleted !== undefined
        ? paymentCompleted
        : draft.editingId
          ? shouldOwnerMarkUnpaidProfitCostPaidOnSave({
              viewerIsStoreOwner: isOwnerDesk,
              paymentCompleted: Boolean(draft.paymentCompleted),
              paymentMethod: draft.paymentMethod,
            })
            ? true
            : undefined
          : paymentCompletedFromPaymentMethod(draft.paymentMethod);
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setSaving(true);
    const link = normalizePurchaseLink(draft.purchaseLink) ?? "";
    const option = normalizePurchaseOption(draft.purchaseOption) ?? "";
    const businessRegistrationNumber =
      normalizeProfitCostBusinessRegistrationNumber(
        draft.businessRegistrationNumber,
      );
    try {
      if (draft.editingId) {
        const editingId = draft.editingId;
        const body: Record<string, unknown> = ownerPaidPartial
          ? {
              id: editingId,
              spaceId: selectedStore.id,
              name,
              amount,
              taxType: draft.taxType,
              paymentMethod: draft.paymentMethod,
              account: draft.account,
              purchaseOption: option,
            }
          : {
              id: editingId,
              spaceId: selectedStore.id,
              name,
              amount,
              taxType: draft.taxType,
              paymentMethod: draft.paymentMethod,
              account: draft.account,
              appliedPeriod: draft.appliedPeriod,
              businessRegistrationNumber,
              ...(purchaseLinkLocked ? {} : { purchaseLink: link }),
              ...(purchaseOptionLocked ? {} : { purchaseOption: option }),
            };
        if (resolvedPaymentCompleted !== undefined) {
          body.paymentCompleted = resolvedPaymentCompleted;
        }
        submitAbortRef.current?.abort();
        const patchController = new AbortController();
        submitAbortRef.current = patchController;
        try {
          const response = await fetch("/api/owner/profit-costs", {
            method: "PATCH",
            credentials: "same-origin",
            signal: patchController.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = (await response.json()) as {
            ok: boolean;
            entry?: ProfitCostEntry;
            error?: string;
          };
          if (!response.ok || !data.ok || !data.entry) {
            setFormError(data.error ?? "비용 수정에 실패했습니다.");
            setSaving(false);
            return;
          }
          setEntries((current) =>
            current.map((row) => (row.id === editingId ? data.entry! : row)),
          );
          finishCostFormSuccess();
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setSaving(false);
            return;
          }
          throw error;
        } finally {
          if (submitAbortRef.current === patchController) {
            submitAbortRef.current = null;
          }
        }
        return;
      }

      setCreateSubmitBusy("register");
      let matchedName: string | null = null;
      nameMatchAbortRef.current?.abort();
      const matchController = new AbortController();
      nameMatchAbortRef.current = matchController;
      try {
        const matchResponse = await fetch(
          "/api/owner/profit-costs/suggest-name-match",
          {
            method: "POST",
            credentials: "same-origin",
            signal: matchController.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name }),
          },
        );
        const matchData = (await matchResponse.json()) as {
          ok?: boolean;
          matchedName?: string | null;
        };
        const candidate =
          typeof matchData.matchedName === "string"
            ? matchData.matchedName.trim()
            : "";
        if (
          candidate &&
          normalizeProfitCostNameForStorage(candidate) !== name
        ) {
          matchedName = candidate;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          setCreateSubmitBusy(null);
          setSaving(false);
          return;
        }
        matchedName = null;
      } finally {
        if (nameMatchAbortRef.current === matchController) {
          nameMatchAbortRef.current = null;
        }
      }

      const createPaid = Boolean(resolvedPaymentCompleted);
      if (matchedName) {
        setCreateSubmitBusy(null);
        setSaving(false);
        setNameMatchModal({
          currentName: name,
          matchedName,
          paymentCompleted: createPaid,
        });
        return;
      }

      const created = await createCostEntry({
        name,
        paymentCompleted: createPaid,
      });
      if (!created) {
        setCreateSubmitBusy(null);
        setSaving(false);
        return;
      }
      finishCostFormSuccess();
    } catch {
      setFormError(
        draft.editingId
          ? "비용 수정에 실패했습니다."
          : "비용 등록에 실패했습니다.",
      );
      setCreateSubmitBusy(null);
      setSaving(false);
    }
  }

  async function resolveNameMatch(
    choice: "distinct" | "use-existing" | "use-new",
  ) {
    if (!nameMatchModal || !selectedStore || !draft || saving) {
      return;
    }
    const { currentName, matchedName, paymentCompleted } = nameMatchModal;
    setSaving(true);
    setFormError(null);
    try {
      if (choice === "distinct") {
        rememberNameMatchChoice(currentName, matchedName, false);
        const created = await createCostEntry({
          name: currentName,
          paymentCompleted,
        });
        if (!created) {
          setSaving(false);
          return;
        }
        finishCostFormSuccess();
        return;
      }

      if (choice === "use-existing") {
        rememberNameMatchChoice(currentName, matchedName, true);
        const created = await createCostEntry({
          name: normalizeProfitCostNameForStorage(matchedName),
          paymentCompleted,
        });
        if (!created) {
          setSaving(false);
          return;
        }
        finishCostFormSuccess();
        return;
      }

      // Create first so a failed create never leaves a rename-only commit.
      rememberNameMatchChoice(currentName, matchedName, true);
      const created = await createCostEntry({
        name: currentName,
        paymentCompleted,
      });
      if (!created) {
        setSaving(false);
        return;
      }
      const renameResponse = await fetch(
        "/api/owner/profit-costs/rename-name",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fromName: matchedName,
            toName: currentName,
          }),
        },
      );
      const renameData = (await renameResponse.json()) as {
        ok: boolean;
        entries?: ProfitCostEntry[];
        error?: string;
      };
      if (!renameResponse.ok || !renameData.ok) {
        setFormError(
          renameData.error ??
            "새 비용은 저장됐지만 기존 명칭 통일에 실패했습니다.",
        );
        setSaving(false);
        setNameMatchModal(null);
        setCreateSubmitBusy(null);
        setFormOpen(false);
        setDraft(null);
        return;
      }
      const renamed = renameData.entries ?? [];
      if (renamed.length > 0) {
        const byId = new Map(renamed.map((row) => [row.id, row]));
        setEntries((current) =>
          current.map((row) => byId.get(row.id) ?? row),
        );
      }
      finishCostFormSuccess();
    } catch {
      setFormError("비용 등록에 실패했습니다.");
      setSaving(false);
    }
  }

  async function confirmDeleteDraft() {
    if (!selectedStore || !draft?.editingId || draft.paymentCompleted || saving) {
      return;
    }
    const editingId = draft.editingId;
    setSaving(true);
    setFormError(null);
    try {
      const response = await fetch(
        `/api/owner/profit-costs?spaceId=${encodeURIComponent(selectedStore.id)}&id=${encodeURIComponent(editingId)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setFormError(data.error ?? "비용 삭제에 실패했습니다.");
        setDeleteConfirmOpen(false);
        setSaving(false);
        return;
      }
      setEntries((current) => current.filter((row) => row.id !== editingId));
      setDeleteConfirmOpen(false);
      setFormOpen(false);
      setDraft(null);
      setRequiredHints(emptyRequiredHints());
      setAccountOpen(false);
      setTaxOpen(false);
      setPeriodOpen(false);
      setAccountChecking(false);
      setTaxChecking(false);
      setSaving(false);
    } catch {
      setFormError("비용 삭제에 실패했습니다.");
      setDeleteConfirmOpen(false);
      setSaving(false);
    }
  }

  function closeUnpaidConfirmModal() {
    if (saving) {
      return;
    }
    setUnpaidConfirmEntry(null);
    setUnpaidConfirmEmail("");
    setUnpaidConfirmEmailError(false);
  }

  useEffect(() => {
    if (!unpaidConfirmEntry) {
      return;
    }
    const timer = window.setTimeout(() => {
      unpaidEmailInputRef.current?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [unpaidConfirmEntry]);

  async function applyPaymentCompleted(
    entry: ProfitCostEntry,
    paymentCompleted: boolean,
    paymentMethod?: ProfitCostPaidPaymentMethod,
  ) {
    setSaving(true);
    try {
      const body: {
        id: string;
        spaceId: string;
        paymentCompleted: boolean;
        paymentMethod?: ProfitCostPaidPaymentMethod;
      } = {
        id: entry.id,
        spaceId: entry.spaceId,
        paymentCompleted,
      };
      if (paymentMethod) {
        body.paymentMethod = paymentMethod;
      }
      const response = await fetch("/api/owner/profit-costs", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as {
        ok: boolean;
        entry?: ProfitCostEntry;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.entry) {
        setFormError(data.error ?? "결제완료 상태 저장에 실패했습니다.");
        setSaving(false);
        return false;
      }
      setEntries((current) =>
        current.map((row) => (row.id === entry.id ? data.entry! : row)),
      );
      setDraft((current) =>
        current?.editingId === entry.id
          ? {
              ...current,
              paymentCompleted: data.entry!.paymentCompleted,
              paymentMethod: data.entry!.paymentMethod,
            }
          : current,
      );
      if (data.entry.paymentCompleted) {
        setDeleteConfirmOpen(false);
      }
      setSaving(false);
      return true;
    } catch {
      setFormError("결제완료 상태 저장에 실패했습니다.");
      setSaving(false);
      return false;
    }
  }

  function closePaidMethodConfirmModal() {
    if (saving) {
      return;
    }
    setPaidMethodConfirmEntry(null);
  }

  async function confirmPaidMethodTransition(
    paymentMethod: ProfitCostPaidPaymentMethod,
  ) {
    if (!paidMethodConfirmEntry || saving) {
      return;
    }
    const ok = await applyPaymentCompleted(
      paidMethodConfirmEntry,
      true,
      paymentMethod,
    );
    if (ok) {
      setPaidMethodConfirmEntry(null);
    }
  }

  async function togglePaymentCompleted(entry: ProfitCostEntry) {
    if (isStaffDesk || saving) {
      return;
    }
    if (entry.paymentCompleted) {
      setUnpaidConfirmEntry(entry);
      setUnpaidConfirmEmail("");
      setUnpaidConfirmEmailError(false);
      return;
    }
    if (isProfitCostPaymentRequestMethod(entry.paymentMethod)) {
      setPaidMethodConfirmEntry(entry);
      return;
    }
    await applyPaymentCompleted(entry, true);
  }

  async function confirmUnpaidTransition() {
    if (!unpaidConfirmEntry || saving) {
      return;
    }
    if (
      !matchesOwnerEmailConfirmation(
        unpaidConfirmEmail,
        user?.email ?? "",
      )
    ) {
      setUnpaidConfirmEmail("");
      setUnpaidConfirmEmailError(true);
      unpaidEmailInputRef.current?.blur();
      return;
    }
    const ok = await applyPaymentCompleted(unpaidConfirmEntry, false);
    if (ok) {
      setUnpaidConfirmEntry(null);
      setUnpaidConfirmEmail("");
      setUnpaidConfirmEmailError(false);
    }
  }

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

  const formFieldsLocked = areFormFieldsLocked();
  const immutablePaidFieldsLocked = areImmutablePaidFieldsLocked();
  const costNameLocked = isCostNameLocked();
  const purchaseLinkLocked = isPurchaseLinkLocked();
  const purchaseOptionLocked = isPurchaseOptionLocked();
  const ownerPaidPartialEdit = isOwnerPaidPartialEdit();
  const paymentMethodOptions = ownerPaidPartialEdit
    ? PROFIT_COST_PAID_PAYMENT_METHOD_OPTIONS
    : PROFIT_COST_PAYMENT_METHOD_OPTIONS;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-rsvd-surface">
      <div className="px-4 pb-24 pt-4">
        <div className="mt-[3px] flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 text-sm font-medium leading-5 text-rsvd-text">
            {PROFIT_COST_REGISTER_TITLE}
          </h2>
          <div className="flex min-w-0 flex-1 justify-center">
            <div className="relative w-[85%] min-w-0">
              <label className="sr-only" htmlFor="profit-cost-name-search">
                {PROFIT_COST_SEARCH_ARIA_LABEL}
              </label>
              <input
                id="profit-cost-name-search"
                type="text"
                value={costNameSearchQuery}
                onChange={(event) => {
                  setCostNameSearchQuery(event.target.value);
                }}
                autoComplete="off"
                enterKeyHint="search"
                aria-label={PROFIT_COST_SEARCH_ARIA_LABEL}
                className="reservation-chat-input h-8 w-full min-w-0 rounded-2xl border border-rsvd-border bg-rsvd-surface py-1 pl-2.5 pr-8 text-sm leading-snug text-rsvd-text outline-none"
              />
              {costNameSearchActive ? (
                <button
                  type="button"
                  aria-label={PROFIT_COST_SEARCH_CLEAR_ARIA_LABEL}
                  onClick={() => {
                    setCostNameSearchQuery("");
                  }}
                  className="absolute inset-y-0 right-0 inline-flex w-8 items-center justify-center text-rsvd-text"
                >
                  <IconRefresh className="h-4 w-4" />
                </button>
              ) : (
                <span
                  className="pointer-events-none absolute inset-y-0 right-0 inline-flex w-8 items-center justify-center text-rsvd-text"
                  aria-hidden="true"
                >
                  <IconSearch className="h-4 w-4" />
                </span>
              )}
            </div>
          </div>
          {isOwnerDesk ? (
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setProfitSelectedSpaceId(selectedSpaceId);
                  syncSharedPeriodFromCostListFilter(listPeriodFilter);
                  beginChromeBodyNav(routes.profileProfitTaxInvoice);
                  router.push(routes.profileProfitTaxInvoice);
                }}
                className="hidden shrink-0 px-0 text-left text-xs font-normal text-rsvd-text-muted md:inline"
              >
                {PROFIT_TAX_INVOICE_LINK_LABEL}
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfitSelectedSpaceId(selectedSpaceId);
                  syncSharedPeriodFromCostListFilter(listPeriodFilter);
                  beginChromeBodyNav(routes.profileProfitPl);
                  router.push(routes.profileProfitPl);
                }}
                className="shrink-0 px-0 text-left text-xs font-normal text-rsvd-text-muted"
              >
                {PROFIT_SIMPLE_PL_LINK_LABEL}
              </button>
            </div>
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
              isStaffDesk ? (
                <div className="flex w-max flex-nowrap items-center gap-2">
                  <button
                    type="button"
                    role="option"
                    aria-selected="true"
                    aria-label="매장 없음"
                    className="inline-flex h-9 w-[2em] shrink-0 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand"
                  />
                </div>
              ) : (
                <p className="whitespace-nowrap text-sm text-rsvd-text-muted">
                  {PROFIT_COST_STORES_EMPTY_MESSAGE}
                </p>
              )
            ) : (
              <div className="flex w-max flex-nowrap items-center gap-2">
                {stores.map((store) => {
                  const selected = store.id === selectedSpaceId;
                  const lockedSingle =
                    stores.length === 1 && selected;
                  const chipEntries = chipEntriesBySpaceId[store.id];
                  const periodCounts =
                    chipEntries !== undefined
                      ? countProfitCostsPaidAndTotalForStorePeriod(
                          chipEntries,
                          store.id,
                          listPeriodFilter,
                        )
                      : null;
                  return (
                    <button
                      key={store.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      aria-disabled={lockedSingle || undefined}
                      onClick={() => {
                        selectStore(store.id);
                      }}
                      className={`inline-flex h-9 shrink-0 items-center justify-center rounded-full border px-3.5 text-sm font-medium transition ${
                        selected
                          ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong"
                          : "border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg"
                      }`}
                    >
                      {formatProfitCostStoreChipLabel(store.name, periodCounts)}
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

        {!formOpen && !bulkOpen ? (
          <div className="mt-4 flex min-h-[2.375rem] items-center justify-between gap-2">
            {selectStoreHint ? (
              <p
                className="text-sm text-rsvd-text-muted"
                role="status"
                aria-live="polite"
              >
                {PROFIT_COST_SELECT_STORE_MESSAGE}
              </p>
            ) : (
              <>
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={PROFIT_COST_ADD_ARIA_LABEL}
                    onClick={openNewCostForm}
                    className="rsvd-status-blink inline-flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center text-rsvd-text"
                  >
                    <ProfitCostAddIcon />
                  </button>
                  {canUseBulkCost ? (
                    <button
                      type="button"
                      aria-label={PROFIT_COST_BULK_ADD_ARIA_LABEL}
                      onClick={openBulkCostPanel}
                      className="ml-[5px] inline-flex h-[2.375rem] shrink-0 items-center justify-center px-0.5 text-[0.825rem] font-medium leading-none tracking-tight text-rsvd-disabled-text"
                    >
                      {PROFIT_COST_BULK_ADD_LABEL}
                    </button>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[0.6875rem] leading-none text-rsvd-text">
                    {PROFIT_COST_LIST_FILTER_BASIS_LABEL}
                  </span>
                  <div
                    ref={listFilterWrapRef}
                    className={`relative ${PROFIT_COST_LIST_TRAILING_WIDTH_CLASS} shrink-0`}
                  >
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={listFilterOpen}
                      aria-controls={listFilterListId}
                      aria-label={PROFIT_COST_LIST_FILTER_ARIA_LABEL}
                      onClick={() => {
                        setListFilterOpen((open) => !open);
                      }}
                      className={`${fieldInputClass(false)} flex h-[2.375rem] items-center justify-between gap-1 px-2.5 text-left text-xs`}
                    >
                      <span className="min-w-0 truncate text-rsvd-text">
                        {labelForProfitCostListPeriodFilter(listPeriodFilter)}
                      </span>
                      <ProfitCostComboChevron />
                    </button>
                    {listFilterOpen ? (
                      <ul
                        id={listFilterListId}
                        role="listbox"
                        aria-label={PROFIT_COST_LIST_FILTER_ARIA_LABEL}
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
                                  clearProfitSelectedPeriodYm();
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
                                  setProfitSelectedPeriodYm(option.value);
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
              </>
            )}
          </div>
        ) : null}

        {bulkOpen && selectedStore ? (
          <ProfitCostBulkPanel
            spaceId={selectedStore.id}
            storeName={selectedStore.name}
            existingEntries={selectedSpaceEntries}
            onClose={() => {
              setBulkOpen(false);
            }}
            onCommitted={(newEntries) => {
              setEntries((current) =>
                sortProfitCostEntriesForList([
                  ...current,
                  ...newEntries,
                ]),
              );
              setBulkOpen(false);
            }}
          />
        ) : null}

        {formOpen && draft ? (
          <div
            ref={formSectionRef}
            className="mt-4 flex scroll-mt-3 flex-col gap-3"
          >
            <p className="truncate text-left text-sm text-rsvd-text tabular-nums">
              {formatProfitCostFormHeader({
                storeName: draft.storeName,
                stampedAt: draft.stampedAt,
              })}
            </p>

            <label className="block">
              <span className="sr-only">{PROFIT_COST_NAME_PLACEHOLDER}</span>
              <input
                type="text"
                value={draft.name}
                maxLength={PROFIT_COST_NAME_MAX_LENGTH}
                disabled={costNameLocked}
                onChange={(event) => {
                  if (costNameLocked) {
                    return;
                  }
                  setFormError(null);
                  clearRequiredHint("name");
                  const name = normalizeProfitCostNameForStorage(
                    event.target.value,
                  );
                  setDraft((current) =>
                    current ? { ...current, name } : current,
                  );
                }}
                onBlur={() => {
                  if (costNameLocked || immutablePaidFieldsLocked) {
                    return;
                  }
                  void suggestBizRegForName();
                }}
                placeholder={PROFIT_COST_NAME_PLACEHOLDER}
                className={`${fieldInputClass(Boolean(draft.editingId), {
                  placeholderDanger: requiredHints.name,
                })} disabled:opacity-100`}
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className="sr-only">{PROFIT_COST_AMOUNT_PLACEHOLDER}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={formFieldsLocked}
                  value={
                    amountFocused
                      ? draft.amount
                      : formatProfitCostAmountDisplay(draft.amount)
                  }
                  onFocus={() => {
                    if (formFieldsLocked) {
                      return;
                    }
                    setAmountFocused(true);
                  }}
                  onBlur={() => {
                    setAmountFocused(false);
                  }}
                  onChange={(event) => {
                    if (formFieldsLocked) {
                      return;
                    }
                    setFormError(null);
                    clearRequiredHint("amount");
                    const amount = sanitizeProfitCostAmountInput(
                      event.target.value,
                    );
                    setDraft((current) =>
                      current ? { ...current, amount } : current,
                    );
                  }}
                  placeholder={PROFIT_COST_AMOUNT_PLACEHOLDER}
                  className={`${fieldInputClass(Boolean(draft.editingId), {
                    placeholderDanger: requiredHints.amount,
                  })} tabular-nums disabled:opacity-100`}
                />
              </label>

              <div ref={taxWrapRef} className="relative min-w-0">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={taxOpen}
                  aria-controls={taxListId}
                  aria-busy={taxChecking}
                  disabled={taxChecking || formFieldsLocked}
                  onClick={() => {
                    void openTaxCombo();
                  }}
                  className={`${fieldInputClass(Boolean(draft.editingId))} flex items-center justify-between gap-2 text-left disabled:opacity-100`}
                >
                  <span
                    className={`min-w-0 truncate ${
                      draft.taxType || taxChecking
                        ? "text-rsvd-text"
                        : requiredHints.taxType
                          ? "text-rsvd-danger"
                          : "text-rsvd-text-muted"
                    }`}
                  >
                    {taxChecking ? (
                      <span aria-live="polite">
                        {PROFIT_COST_ACCOUNT_CHECKING_LABEL}
                        <span className="rsvd-loading-dots" aria-hidden="true" />
                      </span>
                    ) : (
                      draft.taxType || PROFIT_COST_TAX_PLACEHOLDER
                    )}
                  </span>
                  <ProfitCostComboChevron />
                </button>
                {taxOpen ? (
                  <ul
                    id={taxListId}
                    role="listbox"
                    aria-label={PROFIT_COST_TAX_PLACEHOLDER}
                    className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                  >
                    {PROFIT_COST_TAX_OPTIONS.map((item) => {
                      const selected = item === draft.taxType;
                      return (
                        <Fragment key={item}>
                          {item === "해당없음" ? (
                            <li role="presentation">
                              <hr
                                className="mx-3 my-1 border-0 border-t border-rsvd-border"
                                aria-hidden="true"
                              />
                            </li>
                          ) : null}
                          <li role="option" aria-selected={selected}>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                clearRequiredHint("taxType");
                                setDraft((current) =>
                                  current
                                    ? { ...current, taxType: item }
                                    : current,
                                );
                                setTaxOpen(false);
                                rememberTaxChoice(draft.name, item);
                              }}
                              className={`flex w-full px-3.5 py-2.5 text-left text-sm transition ${
                                selected
                                  ? "bg-rsvd-tint text-rsvd-text"
                                  : "text-rsvd-text hover:bg-rsvd-bg"
                              }`}
                            >
                              {item}
                            </button>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div ref={paymentMethodWrapRef} className="relative min-w-0">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={paymentMethodOpen}
                  aria-controls={paymentMethodListId}
                  disabled={formFieldsLocked || isStaffOnlySelectedStore}
                  onClick={() => {
                    if (areFormFieldsLocked() || isStaffOnlySelectedStore) {
                      return;
                    }
                    setAccountOpen(false);
                    setTaxOpen(false);
                    setPeriodOpen(false);
                    setFormError(null);
                    setPaymentMethodOpen((open) => !open);
                  }}
                  className={`${fieldInputClass(Boolean(draft.editingId))} flex items-center justify-between gap-2 text-left disabled:opacity-100`}
                >
                  <span
                    className={`min-w-0 truncate ${
                      draft.paymentMethod
                        ? "text-rsvd-text"
                        : requiredHints.paymentMethod
                          ? "text-rsvd-danger"
                          : "text-rsvd-text-muted"
                    }`}
                  >
                    {draft.paymentMethod ||
                      PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER}
                  </span>
                  {isStaffOnlySelectedStore ? null : (
                    <ProfitCostComboChevron />
                  )}
                </button>
                {paymentMethodOpen && !isStaffOnlySelectedStore ? (
                  <ul
                    id={paymentMethodListId}
                    role="listbox"
                    aria-label={PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER}
                    className="absolute z-20 mt-1 w-full rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                  >
                    {paymentMethodOptions.map((item) => {
                      const selected = item === draft.paymentMethod;
                      return (
                        <Fragment key={item}>
                          {!ownerPaidPartialEdit && item === "결제요청" ? (
                            <li role="presentation">
                              <hr
                                className="mx-3 my-1 border-0 border-t border-rsvd-border"
                                aria-hidden="true"
                              />
                            </li>
                          ) : null}
                          <li role="option" aria-selected={selected}>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                clearRequiredHint("paymentMethod");
                                setDraft((current) =>
                                  current
                                    ? { ...current, paymentMethod: item }
                                    : current,
                                );
                                setPaymentMethodOpen(false);
                              }}
                              className={`flex w-full px-3.5 py-2.5 text-left text-sm transition ${
                                selected
                                  ? "bg-rsvd-tint text-rsvd-text"
                                  : "text-rsvd-text hover:bg-rsvd-bg"
                              }`}
                            >
                              {item}
                            </button>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ul>
                ) : null}
              </div>

              <div ref={accountWrapRef} className="relative min-w-0">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={accountOpen}
                  aria-controls={accountListId}
                  aria-busy={accountChecking}
                  disabled={accountChecking || formFieldsLocked}
                  onClick={() => {
                    setPaymentMethodOpen(false);
                    void openAccountCombo();
                  }}
                  className={`${fieldInputClass(Boolean(draft.editingId))} flex items-center justify-between gap-2 text-left disabled:opacity-100`}
                >
                  <span
                    className={`min-w-0 truncate ${
                      draft.account || accountChecking
                        ? "text-rsvd-text"
                        : requiredHints.account
                          ? "text-rsvd-danger"
                          : "text-rsvd-text-muted"
                    }`}
                  >
                    {accountChecking ? (
                      <span aria-live="polite">
                        {PROFIT_COST_ACCOUNT_CHECKING_LABEL}
                        <span className="rsvd-loading-dots" aria-hidden="true" />
                      </span>
                    ) : (
                      draft.account || PROFIT_COST_ACCOUNT_PLACEHOLDER
                    )}
                  </span>
                  <ProfitCostComboChevron />
                </button>
                {accountOpen ? (
                  <ul
                    id={accountListId}
                    role="listbox"
                    aria-label={PROFIT_COST_ACCOUNT_PLACEHOLDER}
                    className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                  >
                    {PROFIT_COST_ACCOUNT_GROUPS.map((group, groupIndex) => (
                      <li key={`group-${groupIndex}`}>
                        {groupIndex > 0 ? (
                          <hr
                            className="mx-3 my-1 border-0 border-t border-rsvd-border"
                            aria-hidden="true"
                          />
                        ) : null}
                        <ul>
                          {group.items.map((item) => {
                            const selected = item === draft.account;
                            return (
                              <li key={item} role="option" aria-selected={selected}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormError(null);
                                    clearRequiredHint("account");
                                    setDraft((current) =>
                                      current
                                        ? { ...current, account: item }
                                        : current,
                                    );
                                    setAccountOpen(false);
                                    rememberAccountChoice(draft.name, item);
                                  }}
                                  className={`flex w-full px-3.5 py-2.5 text-left text-sm transition ${
                                    selected
                                      ? "bg-rsvd-tint text-rsvd-text"
                                      : "text-rsvd-text hover:bg-rsvd-bg"
                                  }`}
                                >
                                  {item}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>

            <div ref={periodWrapRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={periodOpen}
                aria-controls={periodListId}
                disabled={immutablePaidFieldsLocked}
                onClick={openPeriodCombo}
                className={`${fieldInputClass(Boolean(draft.editingId))} flex items-center justify-between gap-2 text-left disabled:opacity-100`}
              >
                <span
                  className={`min-w-0 truncate ${
                    draft.appliedPeriod
                      ? "text-rsvd-text"
                      : requiredHints.appliedPeriod
                        ? "text-rsvd-danger"
                        : "text-rsvd-text-muted"
                  }`}
                >
                  {draft.appliedPeriod
                    ? labelForProfitCostPeriod(draft.appliedPeriod)
                    : PROFIT_COST_PERIOD_PLACEHOLDER}
                </span>
                <ProfitCostComboChevron />
              </button>
              {periodOpen ? (
                <ul
                  id={periodListId}
                  role="listbox"
                  aria-label={PROFIT_COST_PERIOD_PLACEHOLDER}
                  className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                >
                  {listProfitCostPeriodOptions(draft.stampedAt).map((option) => {
                    const selected = option.value === draft.appliedPeriod;
                    return (
                      <li
                        key={option.value}
                        role="option"
                        aria-selected={selected}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            clearRequiredHint("appliedPeriod");
                            setDraft((current) =>
                              current
                                ? { ...current, appliedPeriod: option.value }
                                : current,
                            );
                            setPeriodOpen(false);
                          }}
                          className={`flex w-full px-3.5 py-2.5 text-left text-sm transition ${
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

            <label className="block">
              <span className="sr-only">{PROFIT_COST_LINK_PLACEHOLDER}</span>
              <input
                type="text"
                inputMode="url"
                value={draft.purchaseLink}
                maxLength={PROFIT_COST_PURCHASE_LINK_MAX_LENGTH}
                disabled={purchaseLinkLocked}
                onChange={(event) => {
                  if (purchaseLinkLocked) {
                    return;
                  }
                  setFormError(null);
                  setDraft((current) =>
                    current
                      ? { ...current, purchaseLink: event.target.value }
                      : current,
                  );
                }}
                placeholder={PROFIT_COST_LINK_PLACEHOLDER}
                className={`${fieldInputClass(Boolean(draft.editingId))} disabled:opacity-100`}
              />
            </label>

            <label className="block">
              <span className="sr-only">{PROFIT_COST_OPTION_PLACEHOLDER}</span>
              <input
                type="text"
                value={draft.purchaseOption}
                maxLength={PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH}
                disabled={purchaseOptionLocked}
                onChange={(event) => {
                  if (purchaseOptionLocked) {
                    return;
                  }
                  setFormError(null);
                  setDraft((current) =>
                    current
                      ? { ...current, purchaseOption: event.target.value }
                      : current,
                  );
                }}
                placeholder={PROFIT_COST_OPTION_PLACEHOLDER}
                className={`${fieldInputClass(Boolean(draft.editingId))} disabled:opacity-100`}
              />
            </label>

            <label className="block">
              <span className="sr-only">
                {PROFIT_COST_BIZ_REG_PLACEHOLDER}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                disabled={immutablePaidFieldsLocked || bizRegChecking}
                value={
                  bizRegChecking
                    ? PROFIT_COST_ACCOUNT_CHECKING_LABEL
                    : draft.businessRegistrationNumber
                }
                maxLength={PROFIT_COST_BIZ_REG_MAX_DIGITS + 2}
                onChange={(event) => {
                  if (immutablePaidFieldsLocked || bizRegChecking) {
                    return;
                  }
                  setFormError(null);
                  setDraft((current) =>
                    current
                      ? {
                          ...current,
                          businessRegistrationNumber: event.target.value,
                        }
                      : current,
                  );
                }}
                onBlur={() => {
                  if (immutablePaidFieldsLocked || bizRegChecking) {
                    return;
                  }
                  const digits = normalizeProfitCostBusinessRegistrationNumber(
                    draft.businessRegistrationNumber,
                  );
                  setDraft((current) =>
                    current
                      ? { ...current, businessRegistrationNumber: digits }
                      : current,
                  );
                  if (digits) {
                    rememberBizRegChoice(draft.name, digits);
                  }
                }}
                placeholder={PROFIT_COST_BIZ_REG_PLACEHOLDER}
                className={`${fieldInputClass(Boolean(draft.editingId))} tabular-nums disabled:opacity-100`}
              />
              <p className="mt-1.5 pl-1 text-[0.7rem] leading-snug text-rsvd-text-muted">
                {PROFIT_COST_BIZ_REG_HELPER_TEXT}
              </p>
            </label>

            {formError ? (
              <p className="text-sm text-rsvd-danger" role="alert">
                {formError}
              </p>
            ) : null}

            <div className="-mt-3">
              <hr
                className="my-[12px] w-full border-0 border-t border-rsvd-border"
                aria-hidden="true"
              />

              {draft.editingId ? (
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={closeCostForm}
                    className={`${CANCEL_BTN_CLASS} col-span-1`}
                  >
                    {PROFIT_COST_CANCEL_LABEL}
                  </button>
                  <button
                    type="button"
                    disabled={saving || draft.paymentCompleted}
                    onClick={() => {
                      setDeleteConfirmOpen(true);
                    }}
                    className={`${CANCEL_BTN_CLASS} col-span-1 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {PROFIT_COST_DELETE_LABEL}
                  </button>
                  <button
                    type="button"
                    disabled={saving || formFieldsLocked}
                    onClick={() => {
                      void submitDraft();
                    }}
                    className={`${CONFIRM_BTN_CLASS} col-span-2 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {PROFIT_COST_EDIT_DONE_LABEL}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={closeCostForm}
                    disabled={saving}
                    className={`${CANCEL_BTN_CLASS} disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {PROFIT_COST_CANCEL_LABEL}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-busy={createSubmitBusy === "register"}
                    onClick={() => {
                      void submitDraft();
                    }}
                    className={`${CONFIRM_BTN_CLASS} disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {createSubmitBusy === "register" ? (
                      <ButtonSpinner tone="on-brand" />
                    ) : (
                      PROFIT_COST_REGISTER_SUBMIT_LABEL
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : null}

        <div
          className={`-mx-4 min-h-32 bg-gradient-to-b from-rsvd-bg to-transparent ${
            formOpen ? "mt-5" : "mt-4"
          }`}
        >
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          {visibleEntries.length === 0 ? (
            <p
              className="mt-4 px-4 text-sm text-rsvd-disabled-bg"
              role="status"
              aria-live="polite"
            >
              {costNameSearchActive && periodVisibleEntries.length > 0
                ? PROFIT_COST_SEARCH_EMPTY_MESSAGE
                : PROFIT_RESULT_EMPTY_MESSAGE}
            </p>
          ) : (
            <ul
              className="mt-4 flex flex-col gap-3 px-4"
              aria-label="저장된 비용"
            >
              {visibleEntries.map((entry) => {
                const purchaseHref = purchaseInfoHttpHref(entry.purchaseLink);
                const purchaseOptionSuffix =
                  formatProfitCostListPurchaseOptionSuffix(entry.purchaseOption);
                return (
                <li
                  key={entry.id}
                  className="flex min-w-0 flex-nowrap items-center gap-2 text-sm text-rsvd-text"
                >
                  <button
                    type="button"
                    onClick={() => {
                      beginEdit(entry);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="flex min-w-0 items-baseline gap-[7px] font-medium text-rsvd-text underline-offset-2 hover:underline">
                      {notOwnFlashEntryId === entry.id ? (
                        <span className="min-w-0 truncate font-normal text-rsvd-text-muted">
                          {PROFIT_COST_NOT_OWN_ENTRY_MESSAGE}
                        </span>
                      ) : (
                        <>
                          <span
                            className={
                              purchaseOptionSuffix
                                ? "min-w-0 truncate md:min-w-max md:shrink-0 md:overflow-visible"
                                : "min-w-0 truncate"
                            }
                          >
                            {entry.name}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {formatProfitCostEntryListAmountDisplay(entry)}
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
                          {purchaseOptionSuffix ? (
                            <span className="hidden min-w-0 truncate text-xs font-normal text-rsvd-text-muted md:block">
                              {purchaseOptionSuffix}
                            </span>
                          ) : null}
                        </>
                      )}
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
                  </button>
                  <div
                    className={`flex ${PROFIT_COST_LIST_TRAILING_WIDTH_CLASS} shrink-0 items-center justify-end gap-2`}
                  >
                    {purchaseHref ? (
                      <a
                        href={purchaseHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={PROFIT_COST_CART_ARIA_LABEL}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-rsvd-text"
                      >
                        <ProfitCostCartIcon />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        aria-label={PROFIT_COST_CART_ARIA_LABEL}
                        className="inline-flex h-8 w-8 shrink-0 cursor-default items-center justify-center text-rsvd-border"
                      >
                        <ProfitCostCartIcon />
                      </button>
                    )}
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[0.6875rem] leading-none text-rsvd-text">
                        {PROFIT_COST_PAYMENT_TOGGLE_LABEL}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={entry.paymentCompleted}
                        aria-label={PROFIT_COST_PAYMENT_TOGGLE_ARIA_LABEL}
                        disabled={saving || isStaffDesk}
                        onClick={() => {
                          void togglePaymentCompleted(entry);
                        }}
                        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                          isStaffDesk
                            ? "cursor-default opacity-100"
                            : "disabled:opacity-60"
                        } ${
                          entry.paymentCompleted
                            ? "bg-rsvd-brand"
                            : "bg-rsvd-border"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-rsvd-surface text-[0.625rem] font-medium leading-none transition ${
                            entry.paymentCompleted
                              ? "translate-x-5 text-rsvd-brand"
                              : "translate-x-0 text-rsvd-text-muted"
                          }`}
                        >
                          {entry.paymentCompleted ? "o" : "x"}
                        </span>
                      </button>
                    </div>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
          {isOwnerDesk && periodVisibleEntries.length > 0 ? (
            <>
              <hr
                className="mx-4 mt-4 border-0 border-t border-rsvd-border"
                aria-hidden="true"
              />
              <div
                className="mt-[15px] flex flex-col gap-1 px-4 pb-1 text-left text-xs font-normal leading-relaxed tabular-nums text-rsvd-text"
                aria-live="polite"
              >
                <p>
                  {`· 총합 ${formatProfitPlSalesDisplay(visibleListAmountSummary.total)}`}
                </p>
                <p>
                  {`· 완료: ${formatProfitPlSalesDisplay(visibleListAmountSummary.paid)}`}
                </p>
                <p className="text-rsvd-danger">
                  {`· 미결제: ${formatProfitPlSalesDisplay(visibleListAmountSummary.unpaid)}`}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {deleteConfirmOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profit-cost-delete-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="profit-cost-delete-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {PROFIT_COST_DELETE_CONFIRM_MESSAGE}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDeleteConfirmOpen(false);
                }}
                className={CANCEL_BTN_CLASS}
              >
                {PROFIT_COST_CANCEL_LABEL}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void confirmDeleteDraft();
                }}
                className={`${CONFIRM_BTN_CLASS} disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
              >
                {PROFIT_COST_DELETE_LABEL}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {paidMethodConfirmEntry ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profit-cost-paid-method-title"
          onClick={closePaidMethodConfirmModal}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm"
            onClick={(event) => {
              event.stopPropagation();
            }}
          >
            <p
              id="profit-cost-paid-method-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {PROFIT_COST_PAID_METHOD_MODAL_MESSAGE}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {PROFIT_COST_PAID_PAYMENT_METHOD_OPTIONS.map((method) => (
                <button
                  key={method}
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void confirmPaidMethodTransition(method);
                  }}
                  className={`${CONFIRM_BTN_CLASS} w-full disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                >
                  {method}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={closePaidMethodConfirmModal}
              className={`${CANCEL_BTN_CLASS} mt-3 w-full`}
            >
              {PROFIT_COST_CANCEL_LABEL}
            </button>
          </div>
        </div>
      ) : null}

      {unpaidConfirmEntry ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profit-cost-unpaid-confirm-title"
          onClick={closeUnpaidConfirmModal}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm"
            onClick={(event) => {
              event.stopPropagation();
            }}
          >
            <p
              id="profit-cost-unpaid-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {PROFIT_COST_UNPAID_CONFIRM_MESSAGE}
            </p>
            <label className="mt-5 block">
              <span className="sr-only">
                {PROFIT_COST_UNPAID_EMAIL_PLACEHOLDER}
              </span>
              <input
                ref={unpaidEmailInputRef}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={unpaidConfirmEmail}
                disabled={saving}
                onFocus={() => {
                  if (unpaidConfirmEmailError) {
                    setUnpaidConfirmEmailError(false);
                  }
                }}
                onChange={(event) => {
                  setUnpaidConfirmEmailError(false);
                  setUnpaidConfirmEmail(event.target.value);
                }}
                placeholder={
                  unpaidConfirmEmailError
                    ? PROFIT_COST_UNPAID_EMAIL_MISMATCH_MESSAGE
                    : PROFIT_COST_UNPAID_EMAIL_PLACEHOLDER
                }
                className={fieldInputClass(false, {
                  placeholderDanger: unpaidConfirmEmailError,
                })}
              />
            </label>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={closeUnpaidConfirmModal}
                className={CANCEL_BTN_CLASS}
              >
                {PROFIT_COST_CANCEL_LABEL}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void confirmUnpaidTransition();
                }}
                className={`${CONFIRM_BTN_CLASS} disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
              >
                {PROFIT_COST_CONFIRM_LABEL}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {nameMatchModal ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profit-cost-name-match-title"
          onClick={() => {
            if (saving) {
              return;
            }
            setNameMatchModal(null);
            setCreateSubmitBusy(null);
            setSaving(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm"
            onClick={(event) => {
              event.stopPropagation();
            }}
          >
            <p
              id="profit-cost-name-match-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {(() => {
                const parts = profitCostNameMatchMessageParts(
                  nameMatchModal.currentName,
                  nameMatchModal.matchedName,
                );
                return (
                  <>
                    {parts.beforeCurrent}
                    <span className="underline underline-offset-2">
                      {parts.currentName}
                    </span>
                    {parts.between}
                    <span className="underline underline-offset-2">
                      {parts.matchedName}
                    </span>
                    {parts.afterMatched}
                  </>
                );
              })()}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void resolveNameMatch("distinct");
                }}
                className={`${CONFIRM_BTN_CLASS} w-full disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
              >
                {PROFIT_COST_NAME_MATCH_DISTINCT_LABEL}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void resolveNameMatch("use-new");
                }}
                className={`${CANCEL_BTN_CLASS} w-full overflow-hidden px-3 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
              >
                <FittingNameMatchUnifyLabel
                  text={formatProfitCostNameMatchUnifyLabel(
                    nameMatchModal.currentName,
                  )}
                />
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void resolveNameMatch("use-existing");
                }}
                className={`${CANCEL_BTN_CLASS} w-full overflow-hidden px-3 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
              >
                <FittingNameMatchUnifyLabel
                  text={formatProfitCostNameMatchUnifyLabel(
                    nameMatchModal.matchedName,
                  )}
                />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
