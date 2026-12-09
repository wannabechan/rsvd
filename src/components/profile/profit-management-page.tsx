"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { UserAvatar } from "@/components/auth/user-avatar";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import {
  useChromeBodyNav,
  useEndChromeBodyNavWhen,
} from "@/components/layout/chrome-body-nav-context";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import { ProfitCostBulkPanel } from "@/components/profile/profit-cost-bulk-panel";
import { fetchProfileAvatarUrls } from "@/data/profile-avatar-client";
import type { AdminSpace } from "@/domain/admin-space";
import { avatarToneForEmail, normalizeEmail } from "@/domain/auth";
import {
  formatProfitCostAppliedYyMm,
  formatProfitCostRegisteredYyMmDd,
  formatProfitCostStamp,
  isValidOptionalPurchaseLink,
  labelForProfitCostPeriod,
  entryMatchesProfitCostListPeriodFilter,
  formatProfitCostAmountDisplay,
  formatProfitCostFormHeader,
  formatProfitCostNameMatchUnifyLabel,
  labelForProfitCostListPeriodFilter,
  profitCostNameMatchMessageParts,
  listProfitCostListFilterMonthOptions,
  listProfitCostPeriodOptions,
  listProfitCostStoreOptions,
  missingProfitCostRequiredFields,
  normalizeProfitCostNameForStorage,
  normalizePurchaseLink,
  parseProfitCostAmount,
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
  PROFIT_COST_CONFIRM_PAYMENT_LABEL,
  PROFIT_COST_DELETE_CONFIRM_MESSAGE,
  PROFIT_COST_DELETE_LABEL,
  PROFIT_COST_EDIT_DONE_LABEL,
  matchesOwnerEmailConfirmation,
  PROFIT_COST_REGISTERED_PERIOD_PREFIX,
  PROFIT_COST_LINK_INVALID_MESSAGE,
  PROFIT_COST_LINK_PLACEHOLDER,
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
  normalizeProfitCostBusinessRegistrationNumber,
  PROFIT_COST_BIZ_REG_MAX_DIGITS,
  PROFIT_COST_PURCHASE_LINK_MAX_LENGTH,
  PROFIT_COST_PAYMENT_METHOD_OPTIONS,
  PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER,
  PROFIT_COST_PAYMENT_TOGGLE_ARIA_LABEL,
  PROFIT_COST_PAYMENT_TOGGLE_LABEL,
  PROFIT_COST_PERIOD_PLACEHOLDER,
  PROFIT_COST_REGISTER_TITLE,
  PROFIT_SIMPLE_PL_LINK_LABEL,
  PROFIT_TAX_INVOICE_LINK_LABEL,
  PROFIT_COST_REQUEST_PAYMENT_LABEL,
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
  sortProfitCostEntriesByRegisteredAtDesc,
  type ProfitCostEntry,
  type ProfitCostListPeriodFilter,
  type ProfitCostPaymentMethod,
  type ProfitCostRequiredField,
  type ProfitCostStoreOption,
  type ProfitCostTaxType,
} from "@/domain/profit-management";
import {
  profileProfitPlForSpace,
  profileProfitTaxInvoiceForSpace,
  routes,
} from "@/lib/routes";
import {
  getProfitSelectedSpaceId,
  setProfitSelectedSpaceId,
} from "@/lib/profit-selected-space";

type NameMatchModalState = {
  currentName: string;
  matchedName: string;
  paymentCompleted: boolean;
};

type CreateSubmitBusy = "request" | "confirm" | null;

/** Matches cart (2rem) + gap-2 (0.5rem) + 결제완료 label≈2.5rem + gap-1.5 + toggle (2.75rem). */
const PROFIT_COST_LIST_TRAILING_WIDTH_CLASS = "w-[8.125rem]";

/** Match iOS 16px inputs; keep button/combo the same box as text fields. */
const INPUT_CLASS_BASE =
  "auth-input box-border w-full rounded-xl border border-rsvd-border px-3.5 py-2.5 text-[16px] leading-normal text-rsvd-text";

function fieldInputClass(
  editing: boolean,
  options?: { placeholderDanger?: boolean },
): string {
  const placeholderClass = options?.placeholderDanger
    ? "placeholder:text-rsvd-danger"
    : "placeholder:text-rsvd-text-muted";
  return `${INPUT_CLASS_BASE} ${placeholderClass} ${
    editing ? "bg-rsvd-bg" : "bg-rsvd-surface"
  }`;
}

function emptyRequiredHints(): Record<ProfitCostRequiredField, boolean> {
  return {
    name: false,
    amount: false,
    taxType: false,
    paymentMethod: false,
    account: false,
    appliedPeriod: false,
  };
}

function requiredHintsFromMissing(
  missing: readonly ProfitCostRequiredField[],
): Record<ProfitCostRequiredField, boolean> {
  const next = emptyRequiredHints();
  for (const field of missing) {
    next[field] = true;
  }
  return next;
}

function ProfitCostPaymentMethodSymbol({
  method,
}: {
  method: ProfitCostPaymentMethod;
}) {
  const shared =
    "h-[0.875rem] w-[0.875rem] shrink-0 self-center text-rsvd-text-muted";
  if (method === "카드결제") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={shared}
        role="img"
        aria-label={method}
      >
        <rect x="1.75" y="3.5" width="12.5" height="9" rx="1.5" />
        <line x1="1.75" y1="6.75" x2="14.25" y2="6.75" />
      </svg>
    );
  }
  if (method === "현금결제") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={shared}
        role="img"
        aria-label={method}
      >
        <rect x="1.75" y="3.75" width="12.5" height="8.5" rx="1.25" />
        <circle cx="8" cy="8" r="1.85" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={shared}
      role="img"
      aria-label={method}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M6.4 6.2a1.7 1.7 0 0 1 3.25.65c0 1.05-1.65 1.35-1.65 2.3" />
      <circle cx="8" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Filled ▼ — half the previous 1.5em size. */
function ProfitCostComboChevron() {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-[0.75em] w-[0.75em] shrink-0 items-center justify-center"
    >
      <svg
        viewBox="0 0 12 8"
        className="absolute h-[0.75em] w-[0.75em] text-rsvd-text-muted"
      >
        <path fill="currentColor" d="M1.2 1.5h9.6L6 6.5 1.2 1.5z" />
      </svg>
    </span>
  );
}

const CANCEL_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg";

const CONFIRM_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong";

const NAME_MATCH_UNIFY_LABEL_BASE_PX = 14;
const NAME_MATCH_UNIFY_LABEL_MIN_PX = 11;
const NAME_MATCH_UNIFY_LABEL_STEP_PX = 0.5;

/** Shrink label font just enough to fit one line inside the button. */
function FittingNameMatchUnifyLabel({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    let size = NAME_MATCH_UNIFY_LABEL_BASE_PX;
    el.style.fontSize = `${size}px`;
    while (
      size > NAME_MATCH_UNIFY_LABEL_MIN_PX &&
      el.scrollWidth > el.clientWidth + 0.5
    ) {
      size -= NAME_MATCH_UNIFY_LABEL_STEP_PX;
      el.style.fontSize = `${size}px`;
    }
  }, [text]);

  return (
    <span
      ref={ref}
      className="block w-full overflow-hidden whitespace-nowrap text-center leading-none"
      style={{ fontSize: `${NAME_MATCH_UNIFY_LABEL_BASE_PX}px` }}
    >
      {text}
    </span>
  );
}

/** Same plus glyph/size as owner-home thumbnail +. */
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

function ProfitCostCartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 5h1.6l1.4 11h11.2l1.6-8H7" />
      <circle cx="9.5" cy="19" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="19" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Circular registrant mark ahead of the cost name (no privilege ring). */
function ProfitCostAuthorAvatar({
  email,
  nickname,
  avatarUrl,
}: {
  email: string;
  nickname: string;
  avatarUrl: string | null;
}) {
  const normalized = normalizeEmail(email);
  if (normalized.includes("@")) {
    return (
      <UserAvatar
        user={{
          email: normalized,
          avatarUrl,
          role: "member",
          ownerVerified: false,
        }}
        sizeClassName="h-5 w-5"
        textClassName="text-[0.625rem]"
      />
    );
  }
  const initial = (nickname.trim().charAt(0) || "?").toUpperCase();
  const tone = avatarToneForEmail(nickname.trim() || "member");
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.625rem] font-medium leading-none"
      style={{ backgroundColor: tone.background, color: tone.foreground }}
    >
      {initial}
    </span>
  );
}

type DraftState = {
  editingId: string | null;
  stampedAt: string;
  storeName: string;
  authorNickname: string;
  name: string;
  amount: string;
  taxType: ProfitCostTaxType | "";
  paymentMethod: ProfitCostPaymentMethod | "";
  account: string;
  appliedPeriod: string;
  businessRegistrationNumber: string;
  purchaseLink: string;
  paymentCompleted: boolean;
};

function emptyDraft(
  storeName: string,
  authorNickname: string,
  now = new Date(),
): DraftState {
  return {
    editingId: null,
    stampedAt: formatProfitCostStamp(now),
    storeName,
    authorNickname: authorNickname.trim() || "회원",
    name: "",
    amount: "",
    taxType: "",
    paymentMethod: "",
    account: "",
    appliedPeriod: "",
    businessRegistrationNumber: "",
    purchaseLink: "",
    paymentCompleted: false,
  };
}

/** 손익관리 desk — owner cost register; staff stays empty. */
export function ProfitManagementPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedSpaceId = searchParams.get("spaceId")?.trim() || null;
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
  const [listPeriodFilter, setListPeriodFilter] =
    useState<ProfitCostListPeriodFilter>(PROFIT_COST_LIST_PERIOD_FILTER_DEFAULT);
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
      router.replace(routes.profileSymbol);
    }
  }, [isReady, isLoggedIn, user?.hasProfitManagement, router]);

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
    let cancelled = false;
    async function load() {
      setLoadingStores(true);
      setError(null);
      try {
        if (isOwnerDesk) {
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
          setSelectedSpaceId((current) => {
            const candidate =
              current ?? requestedSpaceId ?? getProfitSelectedSpaceId();
            const resolved =
              candidate && next.some((row) => row.id === candidate)
                ? candidate
                : null;
            setProfitSelectedSpaceId(resolved);
            return resolved;
          });
          setLoadingStores(false);
          return;
        }
        const response = await fetch("/api/staff/profit-spaces", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          spaces?: ProfitCostStoreOption[];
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
        const next = data.spaces;
        setStores(next);
        setSelectedSpaceId((current) => {
          const candidate =
            current ?? requestedSpaceId ?? getProfitSelectedSpaceId();
          const resolved =
            candidate && next.some((row) => row.id === candidate)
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
  }, [isReady, isLoggedIn, canAccess, isOwnerDesk, requestedSpaceId]);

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

  useEffect(() => {
    return () => {
      clearNotOwnFlashTimer();
    };
  }, []);

  useEffect(() => {
    const emails = [
      ...new Set(
        entries
          .map((row) => normalizeEmail(row.authorEmail))
          .filter((email) => email.includes("@")),
      ),
    ];
    if (emails.length === 0) {
      setAuthorAvatarUrls({});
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

  const selectedSpaceEntries = useMemo(
    () =>
      selectedSpaceId == null
        ? []
        : entries.filter((row) => row.spaceId === selectedSpaceId),
    [entries, selectedSpaceId],
  );

  const visibleEntries = useMemo(
    () =>
      selectedSpaceId == null
        ? []
        : sortProfitCostEntriesByRegisteredAtDesc(
            selectedSpaceEntries.filter((row) =>
              entryMatchesProfitCostListPeriodFilter(
                row.appliedPeriod,
                listPeriodFilter,
              ),
            ),
          ),
    [listPeriodFilter, selectedSpaceEntries, selectedSpaceId],
  );

  const listFilterMonthOptions = useMemo(
    () => listProfitCostListFilterMonthOptions(),
    [],
  );

  /** Paid entries: view-only edit mode (owner + staff). */
  function areFormFieldsLocked(): boolean {
    return Boolean(draft?.editingId && draft.paymentCompleted);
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
    setDraft(emptyDraft(selectedStore.name, user?.nickname ?? "회원"));
  }

  function openBulkCostPanel() {
    if (!isOwnerDesk) {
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
    if (areFormFieldsLocked() || !draft || bizRegChecking) {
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
    const next = selectedSpaceId === spaceId ? null : spaceId;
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
      name: entry.name,
      amount: String(entry.amount),
      taxType: entry.taxType,
      paymentMethod: entry.paymentMethod,
      account: entry.account,
      appliedPeriod: entry.appliedPeriod,
      businessRegistrationNumber: entry.businessRegistrationNumber || "",
      purchaseLink: entry.purchaseLink,
      paymentCompleted: entry.paymentCompleted,
    });
  }

  function openPeriodCombo() {
    if (areFormFieldsLocked()) {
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
        sortProfitCostEntriesByRegisteredAtDesc([...current, data.entry!]),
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
    const missing = missingProfitCostRequiredFields(draft);
    if (missing.length > 0) {
      setRequiredHints(requiredHintsFromMissing(missing));
      setFormError(null);
      return;
    }
    if (!isValidOptionalPurchaseLink(draft.purchaseLink)) {
      setFormError(PROFIT_COST_LINK_INVALID_MESSAGE);
      return;
    }
    const name = normalizeProfitCostNameForStorage(draft.name);
    const amount = parseProfitCostAmount(draft.amount);
    if (amount == null || !draft.taxType || !draft.paymentMethod) {
      return;
    }
    setFormError(null);
    setRequiredHints(emptyRequiredHints());
    setSaving(true);
    const link = normalizePurchaseLink(draft.purchaseLink) ?? "";
    const businessRegistrationNumber =
      normalizeProfitCostBusinessRegistrationNumber(
        draft.businessRegistrationNumber,
      );
    try {
      if (draft.editingId) {
        const editingId = draft.editingId;
        const body: Record<string, unknown> = {
          id: editingId,
          spaceId: selectedStore.id,
          name,
          amount,
          taxType: draft.taxType,
          paymentMethod: draft.paymentMethod,
          account: draft.account,
          appliedPeriod: draft.appliedPeriod,
          businessRegistrationNumber,
          purchaseLink: link,
        };
        if (paymentCompleted !== undefined) {
          body.paymentCompleted = paymentCompleted;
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

      const busy: CreateSubmitBusy =
        paymentCompleted === true ? "confirm" : "request";
      setCreateSubmitBusy(busy);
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

      if (matchedName) {
        setCreateSubmitBusy(null);
        setSaving(false);
        setNameMatchModal({
          currentName: name,
          matchedName,
          paymentCompleted: Boolean(paymentCompleted),
        });
        return;
      }

      const created = await createCostEntry({
        name,
        paymentCompleted: Boolean(paymentCompleted),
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
  ) {
    setSaving(true);
    try {
      const response = await fetch("/api/owner/profit-costs", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entry.id,
          spaceId: entry.spaceId,
          paymentCompleted,
        }),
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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-rsvd-surface">
      <div className="px-4 pb-24 pt-4">
        <div className="mt-[3px] flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-sm font-medium leading-5 text-rsvd-text">
            {PROFIT_COST_REGISTER_TITLE}
          </h2>
          {isOwnerDesk ? (
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const href = profileProfitTaxInvoiceForSpace(selectedSpaceId);
                  beginChromeBodyNav(href);
                  router.push(href);
                }}
                className="shrink-0 px-0 text-left text-xs font-normal text-rsvd-text-muted"
              >
                {PROFIT_TAX_INVOICE_LINK_LABEL}
              </button>
              <button
                type="button"
                onClick={() => {
                  const href = profileProfitPlForSpace(selectedSpaceId);
                  beginChromeBodyNav(href);
                  router.push(href);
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
                  return (
                    <button
                      key={store.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        selectStore(store.id);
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
                  {isOwnerDesk ? (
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
                sortProfitCostEntriesByRegisteredAtDesc([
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
                disabled={formFieldsLocked}
                onChange={(event) => {
                  if (formFieldsLocked) {
                    return;
                  }
                  setFormError(null);
                  clearRequiredHint("name");
                  setDraft((current) =>
                    current
                      ? { ...current, name: event.target.value }
                      : current,
                  );
                }}
                onBlur={() => {
                  if (formFieldsLocked) {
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
                        <li key={item} role="option" aria-selected={selected}>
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
                  disabled={formFieldsLocked}
                  onClick={() => {
                    if (areFormFieldsLocked()) {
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
                  <ProfitCostComboChevron />
                </button>
                {paymentMethodOpen ? (
                  <ul
                    id={paymentMethodListId}
                    role="listbox"
                    aria-label={PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER}
                    className="absolute z-20 mt-1 w-full rounded-xl border border-rsvd-border bg-rsvd-surface py-1 shadow-sm"
                  >
                    {PROFIT_COST_PAYMENT_METHOD_OPTIONS.map((item) => {
                      const selected = item === draft.paymentMethod;
                      return (
                        <li
                          key={item}
                          role="option"
                          aria-selected={selected}
                        >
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
                disabled={formFieldsLocked}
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
                type="url"
                inputMode="url"
                value={draft.purchaseLink}
                maxLength={PROFIT_COST_PURCHASE_LINK_MAX_LENGTH}
                disabled={formFieldsLocked}
                onChange={(event) => {
                  if (formFieldsLocked) {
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
              <span className="sr-only">
                {PROFIT_COST_BIZ_REG_PLACEHOLDER}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                disabled={formFieldsLocked || bizRegChecking}
                value={
                  bizRegChecking
                    ? PROFIT_COST_ACCOUNT_CHECKING_LABEL
                    : draft.businessRegistrationNumber
                }
                maxLength={PROFIT_COST_BIZ_REG_MAX_DIGITS + 2}
                onChange={(event) => {
                  if (formFieldsLocked || bizRegChecking) {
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
                  if (formFieldsLocked || bizRegChecking) {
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
              ) : isStaffDesk ? (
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
                    aria-busy={createSubmitBusy === "request"}
                    onClick={() => {
                      void submitDraft(false);
                    }}
                    className={`${CONFIRM_BTN_CLASS} disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {createSubmitBusy === "request" ? (
                      <ButtonSpinner tone="on-brand" />
                    ) : (
                      PROFIT_COST_REQUEST_PAYMENT_LABEL
                    )}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-10 gap-2">
                  <button
                    type="button"
                    onClick={closeCostForm}
                    disabled={saving}
                    className={`${CANCEL_BTN_CLASS} col-span-2 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {PROFIT_COST_CANCEL_LABEL}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-busy={createSubmitBusy === "request"}
                    onClick={() => {
                      void submitDraft(false);
                    }}
                    className={`${CONFIRM_BTN_CLASS} col-span-4 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {createSubmitBusy === "request" ? (
                      <ButtonSpinner tone="on-brand" />
                    ) : (
                      PROFIT_COST_REQUEST_PAYMENT_LABEL
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-busy={createSubmitBusy === "confirm"}
                    onClick={() => {
                      void submitDraft(true);
                    }}
                    className={`${CONFIRM_BTN_CLASS} col-span-4 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {createSubmitBusy === "confirm" ? (
                      <ButtonSpinner tone="on-brand" />
                    ) : (
                      PROFIT_COST_CONFIRM_PAYMENT_LABEL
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
              {PROFIT_RESULT_EMPTY_MESSAGE}
            </p>
          ) : (
            <ul
              className="mt-4 flex flex-col gap-3 px-4"
              aria-label="저장된 비용"
            >
              {visibleEntries.map((entry) => (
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
                          <span className="min-w-0 truncate">{entry.name}</span>
                          <span className="shrink-0 tabular-nums">
                            ₩{formatProfitCostAmountDisplay(entry.amount)}
                          </span>
                          <span
                            className={`shrink-0 text-xs font-normal text-rsvd-text-muted ${
                              entry.taxType === "비과세" ? "line-through" : ""
                            }`}
                          >
                            vat
                          </span>
                          <ProfitCostPaymentMethodSymbol
                            method={entry.paymentMethod}
                          />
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
                    {entry.purchaseLink ? (
                      <a
                        href={entry.purchaseLink}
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
              ))}
            </ul>
          )}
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
