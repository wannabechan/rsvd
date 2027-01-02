/**
 * Owner 손익관리 / 비용 등록 desk copy and helpers.
 * Keep free of React/Next/DOM.
 */

export const PROFIT_COST_REGISTER_TITLE = "비용 등록";

/** Text link beside the cost desk title → tax invoice check (하위 페이지). */
export const PROFIT_TAX_INVOICE_LINK_LABEL = "증빙자료확인 →|";

/** Tax invoice / 증빙 자료 확인 desk title. */
export const PROFIT_TAX_INVOICE_TITLE = "증빙 자료를 확인하세요.";

/** Text link beside the cost desk title → simple P&L (하위 페이지). */
export const PROFIT_SIMPLE_PL_LINK_LABEL = "간이손익표 →|";

/** Simple P&L desk title. */
export const PROFIT_SIMPLE_PL_TITLE = "손익을 관리하세요";

/** Text link beside the P&L title → cost desk. */
export const PROFIT_COST_DESK_BACK_LINK_LABEL = "|← 비용관리";

export const PROFIT_COST_ADD_ARIA_LABEL = "비용 등록";

/** Placeholder bulk-add control beside + (no action yet). */
export const PROFIT_COST_BULK_ADD_LABEL = "+++...";

export const PROFIT_COST_BULK_ADD_ARIA_LABEL = "일괄 등록 (준비 중)";

export const PROFIT_COST_SELECT_STORE_MESSAGE = "비용 등록 매장을 선택하세요.";

export const PROFIT_COST_STORES_EMPTY_MESSAGE = "비용 관리 대상이 없습니다.";

/** Empty filtered result region (cost desk / simple P&L). */
export const PROFIT_RESULT_EMPTY_MESSAGE = "표시할 항목이 없습니다.";

/** Cost desk list search: vendor-name query matched nothing. */
export const PROFIT_COST_SEARCH_EMPTY_MESSAGE = "검색 결과가 없습니다.";

export const PROFIT_COST_SEARCH_ARIA_LABEL = "결제 업체 이름 검색";

export const PROFIT_COST_SEARCH_CLEAR_ARIA_LABEL = "검색 초기화";

/** Staff tapped a cost row they did not create (flashed ~2s on name/amount/vat). */
export const PROFIT_COST_NOT_OWN_ENTRY_MESSAGE =
  "직접 등록 항목이 아닙니다.";

/** How long to flash {@link PROFIT_COST_NOT_OWN_ENTRY_MESSAGE}. */
export const PROFIT_COST_NOT_OWN_ENTRY_FLASH_MS = 2000;

/** Owner tried to change purchase link/option on someone else's unpaid 결제요청. */
export const PROFIT_COST_OTHERS_UNPAID_PURCHASE_LOCKED_MESSAGE =
  "다른 사람이 등록한 결제요청 비용의 구매 링크와 구매 옵션은 수정할 수 없습니다.";

export const PROFIT_COST_REGISTER_STAMP_PREFIX = "등록일시 ";

export const PROFIT_COST_NAME_PLACEHOLDER = "결제 업체 이름 등록 (필수)";

export const PROFIT_COST_AMOUNT_PLACEHOLDER = "총 결제금 (필수)";

export const PROFIT_COST_TAX_PLACEHOLDER = "과세 여부 (필수)";

export const PROFIT_COST_PAYMENT_METHOD_PLACEHOLDER = "결제 방법 (필수)";

export const PROFIT_COST_ACCOUNT_PLACEHOLDER = "비용 종류 (필수)";

export const PROFIT_COST_PAYMENT_METHOD_OPTIONS = [
  "카드결제",
  "현금결제",
  "기타결제",
  "결제요청",
] as const;

/** Paid methods offered when toggling 결제요청 → 결제완료 on the list. */
export const PROFIT_COST_PAID_PAYMENT_METHOD_OPTIONS = [
  "카드결제",
  "현금결제",
  "기타결제",
] as const;

export type ProfitCostPaidPaymentMethod =
  (typeof PROFIT_COST_PAID_PAYMENT_METHOD_OPTIONS)[number];

export type ProfitCostPaymentMethod =
  (typeof PROFIT_COST_PAYMENT_METHOD_OPTIONS)[number];

export const PROFIT_COST_PAID_METHOD_MODAL_MESSAGE =
  "아래 중 결제방법을 선택하세요.";

export function isKnownProfitCostPaymentMethod(
  value: string,
): value is ProfitCostPaymentMethod {
  return (PROFIT_COST_PAYMENT_METHOD_OPTIONS as readonly string[]).includes(
    value.trim(),
  );
}

/** Payment-method sentinel for unpaid (결제요청) create/import. */
export function isProfitCostPaymentRequestMethod(
  value: string | null | undefined,
): boolean {
  return (value ?? "").trim() === "결제요청";
}

/**
 * Create-form classification: `결제요청` → unpaid; card/cash/other → paid.
 */
export function paymentCompletedFromPaymentMethod(
  value: string | null | undefined,
): boolean {
  return !isProfitCostPaymentRequestMethod(value);
}

/**
 * Owner saving an unpaid 결제요청 as 카드/현금/기타 marks it 결제완료.
 * Leaving 결제요청 keeps the row unpaid. Staff/supervisor do not auto-complete.
 */
export function shouldOwnerMarkUnpaidProfitCostPaidOnSave(input: {
  viewerIsStoreOwner: boolean;
  paymentCompleted: boolean;
  paymentMethod: string | null | undefined;
}): boolean {
  return (
    input.viewerIsStoreOwner &&
    !input.paymentCompleted &&
    paymentCompletedFromPaymentMethod(input.paymentMethod)
  );
}

/**
 * Normalize stored/imported payment method.
 * Maps bulk short labels (`카드`/`현금`/`기타`) and backfills legacy rows to `현금결제`.
 */
export function normalizeProfitCostPaymentMethod(
  value: unknown,
): ProfitCostPaymentMethod {
  const raw = typeof value === "string" ? value.trim() : "";
  if (isKnownProfitCostPaymentMethod(raw)) {
    return raw;
  }
  if (raw === "카드") return "카드결제";
  if (raw === "현금") return "현금결제";
  if (raw === "기타") return "기타결제";
  return "현금결제";
}

/** Shown on account/tax combo triggers while suggest is in flight. */
export const PROFIT_COST_ACCOUNT_CHECKING_LABEL = "Checking";

/** Client/server abort budget for account / tax / name-match suggest (ms). */
export const PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS = 4000;

/** Min LLM/cache confidence to auto-select and persist. */
export const PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN = 0.8;

export const PROFIT_COST_TAX_SUGGEST_TIMEOUT_MS =
  PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS;

export const PROFIT_COST_TAX_SUGGEST_CONFIDENCE_MIN =
  PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN;

export const PROFIT_COST_NAME_MATCH_SUGGEST_TIMEOUT_MS =
  PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS;

export const PROFIT_COST_NAME_MATCH_SUGGEST_CONFIDENCE_MIN =
  PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN;

/** Local character-similarity floor before treating names as the same vendor. */
export const PROFIT_COST_NAME_MATCH_LOCAL_SIMILARITY_MIN = 0.8;

/**
 * Short Hangul vendor names: allow up to this many edits when lengths are close.
 * Ratio-only (≥0.8) misses 4글자 중 2글자 오탈자 (e.g. 항제스산 ↔ 황제수산 = 0.5).
 */
export const PROFIT_COST_NAME_MATCH_LOCAL_MAX_EDIT_DISTANCE = 2;

/** Max stripped cost-name length (storage + suggest). */
export const PROFIT_COST_NAME_MAX_LENGTH = 80;

/** Max purchase-link URL length. */
export const PROFIT_COST_PURCHASE_LINK_MAX_LENGTH = 2048;

/** Max one-line purchase-option length. */
export const PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH = 200;

/** Cap names sent to the name-match LLM (ranked by local similarity). */
export const PROFIT_COST_NAME_MATCH_LLM_CANDIDATE_MAX = 40;

/** Per-owner suggest (account/tax/name-match) budget window. */
export const PROFIT_COST_SUGGEST_RATE_LIMIT_WINDOW_SEC = 60;

/** Max suggest calls per owner per window (covers account+tax+name-match). */
export const PROFIT_COST_SUGGEST_RATE_LIMIT_MAX = 40;

/** Pass-2 evidence AI (OpenAI) — tighter, fail-closed budget. */
export const PROFIT_EVIDENCE_AI_RATE_LIMIT_WINDOW_SEC = 60;
export const PROFIT_EVIDENCE_AI_RATE_LIMIT_MAX = 12;

export const PROFIT_COST_NAME_MATCH_DISTINCT_LABEL = "별도 업체가 맞습니다";

/** `{명칭} 으로 통일` — used for both existing-name and new-name unify buttons. */
export function formatProfitCostNameMatchUnifyLabel(name: string): string {
  return `${name} 으로 통일`;
}

export const PROFIT_COST_PERIOD_PLACEHOLDER = "비용 적용 연월 선택 (필수)";

export const PROFIT_COST_BIZ_REG_PLACEHOLDER = "사업자등록번호 (생략 가능)";

export const PROFIT_COST_BIZ_REG_HELPER_TEXT =
  "사업자등록번호를 입력하면 누락 (세금)계산서를 파악할 수 있습니다.";

/** Max digits stored for optional vendor 사업자등록번호. */
export const PROFIT_COST_BIZ_REG_MAX_DIGITS = 10;

export const PROFIT_COST_BIZ_REG_SUGGEST_TIMEOUT_MS =
  PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS;

export const PROFIT_COST_BIZ_REG_SUGGEST_CONFIDENCE_MIN =
  PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN;

export const PROFIT_COST_LINK_PLACEHOLDER = "구매 링크 (생략 가능)";

export const PROFIT_COST_OPTION_PLACEHOLDER = "구매 옵션 (생략 가능)";

export const PROFIT_COST_LINK_INVALID_MESSAGE = "올바른 링크가 아닙니다.";

export const PROFIT_COST_LIST_FILTER_FROM_3M_LABEL = "3개월전부터";

export const PROFIT_COST_LIST_FILTER_FROM_1Y_LABEL = "1년전부터";

export const PROFIT_COST_LIST_FILTER_BASIS_LABEL = "비용조회기간";

export const PROFIT_COST_LIST_FILTER_ARIA_LABEL = "비용조회기간 필터";

/** 간이손익 페이지 기간 필터 라벨 (비용등록과 별도). */
export const PROFIT_SIMPLE_PL_FILTER_BASIS_LABEL = "적용연월";

export const PROFIT_SIMPLE_PL_FILTER_ARIA_LABEL = "적용연월 필터";

export const PROFIT_TAX_INVOICE_FILTER_BASIS_LABEL = "확인대상기간";

export const PROFIT_TAX_INVOICE_FILTER_ARIA_LABEL = "확인대상기간 필터";

export const PROFIT_TAX_INVOICE_CHECK_BUTTON_LABEL = "증빙 자료 확인";

export const PROFIT_TAX_INVOICE_UPLOAD_MODAL_TITLE =
  "증빙 자료를 업로드하세요.";

export const PROFIT_TAX_INVOICE_UPLOAD_SLOTS = [
  {
    key: "taxInvoice",
    placeholder: "세금계산서 등록",
    requiredPlaceholder: "세금계산서 등록 필수",
    errorPlaceholder: "세금계산서 파일 오류",
  },
  {
    key: "invoice",
    placeholder: "계산서 등록",
    requiredPlaceholder: "계산서 등록 필수",
    errorPlaceholder: "계산서 파일 오류",
  },
  {
    key: "cashReceipt",
    placeholder: "매입지출증빙 등록",
    requiredPlaceholder: "매입지출증빙 등록 필수",
    errorPlaceholder: "매입지출증빙 파일 오류",
  },
] as const;

export type ProfitTaxInvoiceUploadSlotKey =
  (typeof PROFIT_TAX_INVOICE_UPLOAD_SLOTS)[number]["key"];

export const PROFIT_TAX_INVOICE_UPLOAD_BUTTON_LABEL = "업로드";
export const PROFIT_TAX_INVOICE_REUPLOAD_BUTTON_LABEL = "다시 업로드";
export const PROFIT_TAX_INVOICE_UPLOAD_CANCEL_LABEL = "취소";
export const PROFIT_TAX_INVOICE_ANALYZE_BUTTON_LABEL = "증빙자료분석";

export const PROFIT_TAX_INVOICE_UPLOAD_NOTES = [
  "반드시 홈택스에서 내려받은 엑셀 파일을 업로드하세요.",
  "3개 자료를 모두 정확히 업로드해야 분석이 가능합니다.",
  "3가지 증빙 자료를 한 번에 선택하여 업로드할 수 있습니다.",
] as const;

export const PROFIT_TAX_INVOICE_UPLOAD_BATCH_LIMIT_MESSAGE =
  "한 번에 최대 5개, 합계 30MB까지 선택할 수 있습니다.";

/** Default list filter — resets on desk re-entry. */
export const PROFIT_COST_LIST_PERIOD_FILTER_DEFAULT = "from-3m" as const;

/**
 * List applied-period filter.
 * - `from-3m` / `from-1y`: inclusive from cutoff month through future
 * - `month:YYYY-MM`: exact month only
 */
export type ProfitCostListPeriodFilter =
  | typeof PROFIT_COST_LIST_PERIOD_FILTER_DEFAULT
  | "from-1y"
  | `month:${string}`;

/** Tax combo options (가나다 order not needed — fixed pair). */
export const PROFIT_COST_TAX_OPTIONS = ["과세", "비과세", "해당없음"] as const;

/** Name-based tax suggest may only return these (해당없음 is manual-only). */
export const PROFIT_COST_TAX_SUGGEST_OPTIONS = ["과세", "비과세"] as const;

export type ProfitCostTaxType = (typeof PROFIT_COST_TAX_OPTIONS)[number];

export type ProfitCostSuggestableTaxType =
  (typeof PROFIT_COST_TAX_SUGGEST_OPTIONS)[number];

export const PROFIT_COST_CANCEL_LABEL = "취소";

export const PROFIT_COST_DELETE_LABEL = "삭제";

export const PROFIT_COST_DELETE_CONFIRM_MESSAGE =
  "해당 비용을 삭제하시겠습니까?";

export const PROFIT_COST_EDIT_MODE_LABEL = "수정모드";

export const PROFIT_COST_EDIT_DONE_LABEL = "수정완료";

export const PROFIT_COST_REQUEST_PAYMENT_LABEL = "결제요청";

export const PROFIT_COST_CONFIRM_PAYMENT_LABEL = "결제완료";

/** Create-form primary submit (classifies paid vs 결제요청 via payment method). */
export const PROFIT_COST_REGISTER_SUBMIT_LABEL = "비용등록";

export const PROFIT_COST_PAYMENT_TOGGLE_LABEL = "결제완료";

export const PROFIT_COST_PAYMENT_TOGGLE_ARIA_LABEL = "결제완료";

/** Owner: paid → unpaid confirmation modal body. */
export const PROFIT_COST_UNPAID_CONFIRM_MESSAGE =
  "결제 완료 항목입니다. 미결제 상태로 전환하시겠습니까? 미결제 전환을 희망하실 경우 아래 사항을 입력하시고 확인 버튼을 눌러주세요.";

export const PROFIT_COST_UNPAID_EMAIL_PLACEHOLDER = "사장님 이메일 입력";

export const PROFIT_COST_UNPAID_EMAIL_MISMATCH_MESSAGE =
  "이메일이 맞지 않습니다.";

export const PROFIT_COST_CONFIRM_LABEL = "확인";

/**
 * Owner unpaid-confirm gate: typed email must match signed-in owner email.
 * Empty / malformed / mismatched → false.
 */
export function matchesOwnerEmailConfirmation(
  typedEmail: string,
  ownerEmail: string,
): boolean {
  const typed = typedEmail.trim().toLowerCase();
  const owner = ownerEmail.trim().toLowerCase();
  return Boolean(
    typed.includes("@") && owner.includes("@") && typed === owner,
  );
}

export const PROFIT_COST_APPLIED_PERIOD_PREFIX = "적용 ";

export const PROFIT_COST_REGISTERED_PERIOD_PREFIX = "등록 ";

export const PROFIT_COST_CART_ARIA_LABEL = "구매 링크 열기";

/**
 * Remittance outside operating cost — payment-request communication only.
 * Excluded from 간이손익표 cost tables / 총비용 (see
 * {@link isProfitCostExcludedFromSimplePlTotal}).
 */
export const PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER = "비용외송금";

/** Labor account — amounts hidden from non-owners except their own rows. */
export const PROFIT_COST_ACCOUNT_LABOR = "인건비";

/** Fixed mosaic shown when a labor amount must stay hidden. */
export const PROFIT_COST_AMOUNT_MASKED_DISPLAY = "₩***,***";

/** Cost account groups — items sorted 가나다 within each group. */
export const PROFIT_COST_ACCOUNT_GROUPS: ReadonlyArray<{
  readonly items: readonly string[];
}> = [
  {
    items: sortKo(["식자재", "음료", "주류", "부자재"]),
  },
  {
    items: sortKo(["인건비", "복리후생비", "외주용역비"]),
  },
  {
    items: sortKo([
      "소모품",
      "주방기물",
      "홀기물",
      "매장유지비",
      "수선비",
      "위생방역비",
      "사무비",
    ]),
  },
  {
    items: sortKo(["임관리비", "수도광열비", "통신비", "보험료"]),
  },
  {
    items: sortKo(["지급수수료", "광고선전비", "운송비", "교통비", "접대비"]),
  },
  {
    items: sortKo(["세무기장료", "세금공과금", "이자비용", "기타"]),
  },
  {
    // Trailing group (separator in combo): not part of operating-cost totals.
    items: [PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER],
  },
];

export type ProfitCostStoreStaffRole = "staff" | "supervisor";

export type ProfitCostStoreOption = {
  id: string;
  name: string;
  /** Staff desk chips only — membership role on that space. */
  staffRole?: ProfitCostStoreStaffRole;
};

export type ProfitCostPeriodOption = {
  /** Canonical `YYYY-MM`. */
  value: string;
  /** Display `YYYY년 M월`. */
  label: string;
};

export type ProfitCostEntry = {
  id: string;
  spaceId: string;
  storeName: string;
  /** Display stamp: `yymmdd hh:mm`. */
  stampedAt: string;
  /** Nickname of the owner who created the entry. */
  authorNickname: string;
  /** Normalized email of the creator (empty on legacy rows). */
  authorEmail: string;
  name: string;
  /** Total payment amount in KRW (integer >= 0). */
  amount: number;
  taxType: ProfitCostTaxType;
  paymentMethod: ProfitCostPaymentMethod;
  account: string;
  /** Applied cost period `YYYY-MM`. */
  appliedPeriod: string;
  /**
   * Vendor 사업자등록번호 — digits only, no `-`/spaces.
   * Empty on legacy rows and when omitted.
   */
  businessRegistrationNumber: string;
  purchaseLink: string;
  /** Optional one-line purchase option / memo. Empty on legacy rows until migrated. */
  purchaseOption: string;
  paymentCompleted: boolean;
  /**
   * Response-only: amount was redacted for this viewer.
   * Never persisted to storage.
   */
  amountHidden?: boolean;
};

/**
 * True when this cost was created by `email`.
 * Legacy rows without `authorEmail` are never treated as owned.
 */
export function isProfitCostEntryOwnedByEmail(
  entry: Pick<ProfitCostEntry, "authorEmail">,
  email: string,
): boolean {
  const author = entry.authorEmail.trim().toLowerCase();
  const self = email.trim().toLowerCase();
  return Boolean(author.includes("@") && self.includes("@") && author === self);
}

/**
 * Owner cannot rewrite purchase info on unpaid 결제요청 rows registered by
 * someone else (supervisor/staff). Own unpaid rows stay editable. Legacy rows
 * without `authorEmail` count as owner-authored.
 */
export function shouldLockOthersUnpaidProfitCostPurchaseInfo(input: {
  paymentCompleted: boolean;
  authorEmail: string;
  viewerEmail: string;
  viewerIsStoreOwner: boolean;
}): boolean {
  if (!input.viewerIsStoreOwner || input.paymentCompleted) {
    return false;
  }
  const author = input.authorEmail.trim();
  if (!author.includes("@")) {
    return false;
  }
  return !isProfitCostEntryOwnedByEmail(
    { authorEmail: input.authorEmail },
    input.viewerEmail,
  );
}

/**
 * Paid-row fields the store owner may still patch.
 * Staff stay view-only on 결제완료. Period / bizreg / purchase link stay locked.
 */
export const PROFIT_COST_OWNER_PAID_EDITABLE_FIELDS = [
  "name",
  "amount",
  "taxType",
  "paymentMethod",
  "account",
  "purchaseOption",
  "paymentCompleted",
] as const;

export function isProfitCostOwnerPaidEditableField(key: string): boolean {
  return (PROFIT_COST_OWNER_PAID_EDITABLE_FIELDS as readonly string[]).includes(
    key,
  );
}

/**
 * 결제 업체 이름 locks on 결제완료 for staff. The store owner may still
 * rewrite the name, including costs registered by supervisor/staff.
 */
export function shouldLockPaidProfitCostName(input: {
  editing: boolean;
  paymentCompleted: boolean;
  viewerIsStoreOwner: boolean;
}): boolean {
  return (
    input.editing && input.paymentCompleted && !input.viewerIsStoreOwner
  );
}

/**
 * 구매 옵션 locks on 결제완료 for staff. The store owner may still
 * rewrite the option, including costs registered by supervisor/staff.
 * 구매 링크 stays locked on every paid row.
 */
export function shouldLockPaidProfitCostPurchaseOption(input: {
  editing: boolean;
  paymentCompleted: boolean;
  viewerIsStoreOwner: boolean;
}): boolean {
  return (
    input.editing && input.paymentCompleted && !input.viewerIsStoreOwner
  );
}

export function isProfitCostLaborAccount(account: string): boolean {
  return account.trim() === PROFIT_COST_ACCOUNT_LABOR;
}

/**
 * Non-owners must not see others' 인건비 amounts (own rows stay visible for edit).
 */
export function shouldHideProfitCostLaborAmount(input: {
  account: string;
  authorEmail: string;
  viewerEmail: string;
  viewerIsStoreOwner: boolean;
}): boolean {
  if (input.viewerIsStoreOwner) {
    return false;
  }
  if (!isProfitCostLaborAccount(input.account)) {
    return false;
  }
  return !isProfitCostEntryOwnedByEmail(
    { authorEmail: input.authorEmail },
    input.viewerEmail,
  );
}

/**
 * Zero amount + `amountHidden` for labor rows the viewer must not see.
 * Never write the result back to storage.
 */
export function redactProfitCostEntryForViewer(
  entry: ProfitCostEntry,
  viewer: { email: string; isStoreOwner: boolean },
): ProfitCostEntry {
  if (
    !shouldHideProfitCostLaborAmount({
      account: entry.account,
      authorEmail: entry.authorEmail,
      viewerEmail: viewer.email,
      viewerIsStoreOwner: viewer.isStoreOwner,
    })
  ) {
    if (entry.amountHidden) {
      return { ...entry, amountHidden: false };
    }
    return entry;
  }
  return { ...entry, amount: 0, amountHidden: true };
}

export function redactProfitCostEntriesForViewer(
  entries: readonly ProfitCostEntry[],
  viewer: { email: string; isStoreOwner: boolean },
): ProfitCostEntry[] {
  return entries.map((entry) => redactProfitCostEntryForViewer(entry, viewer));
}

/** List-row amount: real `₩1,234` or mosaic `₩***,***`. */
export function formatProfitCostEntryListAmountDisplay(
  entry: Pick<ProfitCostEntry, "amount" | "amountHidden">,
): string {
  if (entry.amountHidden) {
    return PROFIT_COST_AMOUNT_MASKED_DISPLAY;
  }
  return `₩${formatProfitCostAmountDisplay(entry.amount)}`;
}

/** Any 인건비 row in the period (including amount-hidden response rows). */
export function profitPlPeriodHasLaborCosts(
  entries: readonly Pick<ProfitCostEntry, "account" | "appliedPeriod">[],
  periodYm: string,
): boolean {
  return entries.some(
    (entry) =>
      entry.appliedPeriod === periodYm &&
      isProfitCostLaborAccount(entry.account),
  );
}

/**
 * Non-owner P&L: mosaic 인건비 row and any aggregate that includes it
 * (총비용 / 간이손익 / detail amounts).
 */
export function shouldMaskProfitPlLaborRelatedAmounts(input: {
  viewerIsStoreOwner: boolean;
  hasLaborCostsInPeriod: boolean;
}): boolean {
  return !input.viewerIsStoreOwner && input.hasLaborCostsInPeriod;
}

export function formatProfitPlAmountOrMasked(
  amount: number,
  masked: boolean,
): string {
  if (masked) {
    return PROFIT_COST_AMOUNT_MASKED_DISPLAY;
  }
  return formatProfitCostAmountDisplay(amount);
}

export function formatProfitPlWonOrMasked(
  amount: number,
  masked: boolean,
): string {
  if (masked) {
    return PROFIT_COST_AMOUNT_MASKED_DISPLAY;
  }
  return formatProfitPlSalesDisplay(amount);
}

export function formatProfitPlSignedWonOrMasked(
  amount: number,
  masked: boolean,
): string {
  if (masked) {
    return PROFIT_COST_AMOUNT_MASKED_DISPLAY;
  }
  return formatProfitPlSignedWonDisplay(amount);
}

export function createProfitCostId(): string {
  return `cost-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isKnownProfitCostAccount(account: string): boolean {
  const trimmed = account.trim();
  for (const group of PROFIT_COST_ACCOUNT_GROUPS) {
    if (group.items.includes(trimmed)) {
      return true;
    }
  }
  return false;
}

/**
 * True for accounts that stay on the cost desk for remittance/payment
 * communication but must not enter 간이손익표 비용 정리 / 총비용.
 */
export function isProfitCostExcludedFromSimplePlTotal(account: string): boolean {
  return account.trim() === PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER;
}

/** Flat list of allowed cost accounts (combo options, unchanged order by group). */
export function listProfitCostAccounts(): string[] {
  const out: string[] = [];
  for (const group of PROFIT_COST_ACCOUNT_GROUPS) {
    for (const item of group.items) {
      out.push(item);
    }
  }
  return out;
}

/** Accounts offered to auto-suggest (excludes remittance-only kinds). */
export function listProfitCostAccountsForSuggest(): string[] {
  return listProfitCostAccounts().filter(
    (account) => !isProfitCostExcludedFromSimplePlTotal(account),
  );
}

/** Persist / validate cost names with all whitespace removed. */
export function normalizeProfitCostNameForStorage(name: string): string {
  return name.replace(/\s+/g, "").slice(0, PROFIT_COST_NAME_MAX_LENGTH);
}

/**
 * Cost-desk vendor search: partial match, ignore spaces, case-insensitive.
 * Empty query matches every name.
 */
export function profitCostNameMatchesSearchQuery(
  name: string,
  query: string,
): boolean {
  const needle = normalizeProfitCostNameForStorage(query).toLocaleLowerCase(
    "ko-KR",
  );
  if (!needle) {
    return true;
  }
  const haystack = normalizeProfitCostNameForStorage(name).toLocaleLowerCase(
    "ko-KR",
  );
  return haystack.includes(needle);
}

/** Cache / suggest key: same as storage (no whitespace). */
export function normalizeProfitCostNameForSuggest(name: string): string {
  return normalizeProfitCostNameForStorage(name);
}

/** Levenshtein edit distance for short cost-name strings. */
export function profitCostNameEditDistance(a: string, b: string): number {
  const left = a;
  const right = b;
  if (left === right) {
    return 0;
  }
  if (!left.length) {
    return right.length;
  }
  if (!right.length) {
    return left.length;
  }
  const rows = left.length + 1;
  const cols = right.length + 1;
  const prev = new Array<number>(cols);
  const curr = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) {
    prev[j] = j;
  }
  for (let i = 1; i < rows; i += 1) {
    curr[0] = i;
    const leftCh = left.charCodeAt(i - 1);
    for (let j = 1; j < cols; j += 1) {
      const cost = leftCh === right.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j < cols; j += 1) {
      prev[j] = curr[j] ?? 0;
    }
  }
  return prev[right.length] ?? right.length;
}

/**
 * Character similarity 0–1 after whitespace strip.
 * Exact match → 1; short near-misses and containment boost the score.
 */
export function profitCostNameSimilarity(a: string, b: string): number {
  const left = normalizeProfitCostNameForStorage(a);
  const right = normalizeProfitCostNameForStorage(b);
  if (!left || !right) {
    return 0;
  }
  if (left === right) {
    return 1;
  }
  const maxLen = Math.max(left.length, right.length);
  const minLen = Math.min(left.length, right.length);
  const distance = profitCostNameEditDistance(left, right);
  let score = 1 - distance / maxLen;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length >= 2 && longer.includes(shorter)) {
    score = Math.max(score, 0.85);
  }
  // Short Korean vendor stems: 1–2 edits with similar length → likely same.
  if (
    minLen >= 3 &&
    Math.abs(left.length - right.length) <= 1 &&
    distance > 0 &&
    distance <= PROFIT_COST_NAME_MATCH_LOCAL_MAX_EDIT_DISTANCE
  ) {
    score = Math.max(score, PROFIT_COST_NAME_MATCH_LOCAL_SIMILARITY_MIN);
  }
  return Math.max(0, Math.min(1, score));
}

/**
 * Best existing name that is similar but not identical (after strip).
 * `existingNames` should be unique stored spellings.
 */
export function pickBestSimilarProfitCostName(
  name: string,
  existingNames: readonly string[],
  minSimilarity = PROFIT_COST_NAME_MATCH_LOCAL_SIMILARITY_MIN,
): { name: string; similarity: number } | null {
  const normalized = normalizeProfitCostNameForStorage(name);
  if (!normalized) {
    return null;
  }
  let best: { name: string; similarity: number } | null = null;
  const seen = new Set<string>();
  for (const raw of existingNames) {
    const candidate = raw.trim();
    const key = normalizeProfitCostNameForStorage(candidate);
    if (!candidate || !key || key === normalized || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const similarity = profitCostNameSimilarity(normalized, key);
    if (similarity < minSimilarity) {
      continue;
    }
    if (!best || similarity > best.similarity) {
      best = { name: candidate, similarity };
    }
  }
  return best;
}

/**
 * Rank existing names by local similarity for LLM context (capped).
 * Keeps the most relevant vendors when the catalog is large.
 */
export function rankProfitCostNamesForLlmMatch(
  name: string,
  existingNames: readonly string[],
  limit = PROFIT_COST_NAME_MATCH_LLM_CANDIDATE_MAX,
): string[] {
  const normalized = normalizeProfitCostNameForStorage(name);
  if (!normalized || limit <= 0) {
    return [];
  }
  const scored: Array<{ name: string; similarity: number }> = [];
  const seen = new Set<string>();
  for (const raw of existingNames) {
    const candidate = raw.trim();
    const key = normalizeProfitCostNameForStorage(candidate);
    if (!candidate || !key || key === normalized || seen.has(key)) {
      continue;
    }
    seen.add(key);
    scored.push({
      name: candidate,
      similarity: profitCostNameSimilarity(normalized, key),
    });
  }
  scored.sort((a, b) => {
    const byScore = b.similarity - a.similarity;
    if (byScore !== 0) {
      return byScore;
    }
    return a.name.localeCompare(b.name, "ko");
  });
  return scored.slice(0, limit).map((row) => row.name);
}

export type ProfitCostAccountSuggestResult = {
  account: string | null;
  confidence: number;
  source: "cache" | "llm" | "none";
};

export type ProfitCostTaxSuggestResult = {
  taxType: ProfitCostTaxType | null;
  confidence: number;
  source: "cache" | "llm" | "none";
};

export type ProfitCostNameMatchSuggestResult = {
  /** Existing stored name guessed as the same vendor; null = treat as new. */
  matchedName: string | null;
  confidence: number;
  source: "cache" | "local" | "llm" | "none";
};

export type ProfitCostBizRegSuggestResult = {
  businessRegistrationNumber: string | null;
  confidence: number;
  source: "cache" | "local" | "llm" | "none";
};

/**
 * Strip `-` / whitespace (and any non-digits); store digits only.
 * Empty input → empty string (omitted / legacy).
 */
export function normalizeProfitCostBusinessRegistrationNumber(
  value: string | null | undefined,
): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/\D/g, "").slice(0, PROFIT_COST_BIZ_REG_MAX_DIGITS);
}

/**
 * Modal copy parts for create-time similar cost-name confirmation.
 * UI underlines `currentName` and `matchedName`.
 */
export function profitCostNameMatchMessageParts(
  currentName: string,
  matchedName: string,
): {
  beforeCurrent: string;
  currentName: string;
  between: string;
  matchedName: string;
  afterMatched: string;
} {
  return {
    beforeCurrent: "새로 등록하신 ",
    currentName,
    between: " 이름이 기존 등록 업체인 ",
    matchedName,
    afterMatched:
      " 이름과 유사합니다. 별도 업체로 둘지, 같은 업체로 이름을 통일할지 선택해 주세요.",
  };
}

/** Plain-text version of the name-match modal message (a11y / logs). */
export function formatProfitCostNameMatchMessage(
  currentName: string,
  matchedName: string,
): string {
  const parts = profitCostNameMatchMessageParts(currentName, matchedName);
  return `${parts.beforeCurrent}${parts.currentName}${parts.between}${parts.matchedName}${parts.afterMatched}`;
}

export function isKnownProfitCostTaxType(
  value: string,
): value is ProfitCostTaxType {
  return (PROFIT_COST_TAX_OPTIONS as readonly string[]).includes(value.trim());
}

export function isSuggestableProfitCostTaxType(
  value: string,
): value is ProfitCostSuggestableTaxType {
  return (PROFIT_COST_TAX_SUGGEST_OPTIONS as readonly string[]).includes(
    value.trim(),
  );
}

/** `해당없음` — excluded from tax-invoice evidence matching. */
export function isProfitCostTaxNotApplicable(
  value: string | null | undefined,
): boolean {
  return (value ?? "").trim() === "해당없음";
}

/** List UI: strike through 과세-style mark for 비과세 / 해당없음. */
export function profitCostTaxTypeUsesStrikeThrough(
  value: string | null | undefined,
): boolean {
  const tax = (value ?? "").trim();
  return tax === "비과세" || tax === "해당없음";
}

/** Digits only for the amount field. */
export function sanitizeProfitCostAmountInput(raw: string): string {
  return raw.replace(/\D/g, "");
}

/** Parse digit-only amount; empty / invalid → null. */
export function parseProfitCostAmount(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) {
      return null;
    }
    return raw;
  }
  const digits = sanitizeProfitCostAmountInput(raw);
  if (!digits) {
    return null;
  }
  const n = Number(digits);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    return null;
  }
  return n;
}

/** Thousand-separated display for blur state; empty stays empty. */
export function formatProfitCostAmountDisplay(raw: string | number): string {
  const digits =
    typeof raw === "number"
      ? sanitizeProfitCostAmountInput(String(raw))
      : sanitizeProfitCostAmountInput(raw);
  if (!digits) {
    return "";
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Registration stamp `yymmdd hh:mm` → `yy/mm/dd hh:mm`. */
export function formatProfitCostRegisteredDateTime(stampedAt: string): string {
  const match = /^(\d{2})(\d{2})(\d{2})\s+(\d{2}:\d{2})$/.exec(
    stampedAt.trim(),
  );
  if (!match) {
    return stampedAt.trim();
  }
  return `${match[1]}/${match[2]}/${match[3]} ${match[4]}`;
}

/** Form header: `{매장명칭} - 등록일시 yy/mm/dd hh:mm`. */
export function formatProfitCostFormHeader(input: {
  storeName: string;
  stampedAt: string;
}): string {
  const store = input.storeName.trim() || "매장";
  return `${store} - ${PROFIT_COST_REGISTER_STAMP_PREFIX}${formatProfitCostRegisteredDateTime(input.stampedAt)}`;
}

/**
 * Cost list order:
 * 1) 적용연월 newest
 * 2) unpaid (결제요청) before paid
 * 3) 등록일시 (`stampedAt` `yymmdd hh:mm`) newest
 * 4) name 가나다
 * then id as tie-break.
 */
export function sortProfitCostEntriesForList(
  entries: readonly ProfitCostEntry[],
): ProfitCostEntry[] {
  return [...entries].sort((a, b) => {
    const byApplied = b.appliedPeriod.localeCompare(a.appliedPeriod);
    if (byApplied !== 0) {
      return byApplied;
    }
    if (a.paymentCompleted !== b.paymentCompleted) {
      return a.paymentCompleted ? 1 : -1;
    }
    const byStamp = b.stampedAt.localeCompare(a.stampedAt);
    if (byStamp !== 0) {
      return byStamp;
    }
    const byName = a.name.localeCompare(b.name, "ko");
    if (byName !== 0) {
      return byName;
    }
    return b.id.localeCompare(a.id);
  });
}

export function normalizeProfitCostEntry(
  raw: Partial<ProfitCostEntry> | null | undefined,
): ProfitCostEntry | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const spaceId = typeof raw.spaceId === "string" ? raw.spaceId.trim() : "";
  const storeName =
    typeof raw.storeName === "string" ? raw.storeName.trim() || "매장" : "매장";
  const stampedAt =
    typeof raw.stampedAt === "string" ? raw.stampedAt.trim() : "";
  const authorNickname =
    typeof raw.authorNickname === "string"
      ? raw.authorNickname.trim() || "회원"
      : "회원";
  const authorEmailRaw =
    typeof raw.authorEmail === "string" ? raw.authorEmail.trim() : "";
  const authorEmail = authorEmailRaw.includes("@")
    ? authorEmailRaw.toLowerCase()
    : "";
  const name =
    typeof raw.name === "string"
      ? normalizeProfitCostNameForStorage(raw.name)
      : "";
  const account = typeof raw.account === "string" ? raw.account.trim() : "";
  const appliedPeriod =
    typeof raw.appliedPeriod === "string" ? raw.appliedPeriod.trim() : "";
  const purchaseLink =
    typeof raw.purchaseLink === "string"
      ? raw.purchaseLink.trim().slice(0, PROFIT_COST_PURCHASE_LINK_MAX_LENGTH)
      : "";
  const hasPurchaseOptionField = typeof raw.purchaseOption === "string";
  const purchaseOption = hasPurchaseOptionField
    ? (raw.purchaseOption ?? "")
        .trim()
        .slice(0, PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH)
    : "";
  const migratedPurchase = hasPurchaseOptionField
    ? {
        purchaseLink: normalizePurchaseLink(purchaseLink) ?? "",
        purchaseOption: normalizePurchaseOption(purchaseOption) ?? "",
      }
    : migrateLegacyPurchaseMemo({
        purchaseLink,
        purchaseOption,
      });
  const amountRaw = (raw as { amount?: unknown }).amount;
  const businessRegistrationNumber =
    normalizeProfitCostBusinessRegistrationNumber(
      typeof raw.businessRegistrationNumber === "string"
        ? raw.businessRegistrationNumber
        : "",
    );
  const amountParsed =
    amountRaw === undefined || amountRaw === null
      ? 0
      : parseProfitCostAmount(amountRaw as string | number);
  const taxRaw =
    typeof raw.taxType === "string" ? raw.taxType.trim() : "";
  // Legacy rows without tax default to 과세 so the list still loads.
  const taxType: ProfitCostTaxType = isKnownProfitCostTaxType(taxRaw)
    ? taxRaw
    : "과세";
  // Legacy rows without paymentMethod backfill to 현금결제.
  const paymentMethod: ProfitCostPaymentMethod =
    normalizeProfitCostPaymentMethod(raw.paymentMethod);
  if (
    !id ||
    !spaceId ||
    !stampedAt ||
    !name ||
    !account ||
    !appliedPeriod ||
    amountParsed == null ||
    !/^(\d{4})-(\d{2})$/.test(appliedPeriod)
  ) {
    return null;
  }
  return {
    id,
    spaceId,
    storeName,
    stampedAt,
    authorNickname,
    authorEmail,
    name,
    amount: amountParsed,
    taxType,
    paymentMethod,
    account,
    appliedPeriod,
    businessRegistrationNumber,
    purchaseLink: migratedPurchase.purchaseLink,
    purchaseOption: migratedPurchase.purchaseOption,
    paymentCompleted: Boolean(raw.paymentCompleted),
  };
}

/** Owner-owned stores eligible for 비용 등록 (손익관리 on). */
export function listProfitCostStoreOptions(
  spaces: ReadonlyArray<{
    id: string;
    name: string;
    profitManagementEnabled?: boolean;
  }>,
): ProfitCostStoreOption[] {
  const out: ProfitCostStoreOption[] = [];
  for (const space of spaces) {
    if (!space.profitManagementEnabled) {
      continue;
    }
    out.push({
      id: space.id,
      name: space.name.trim() || "매장",
    });
  }
  return out;
}

/**
 * Initial store chip selection for 비용/손익 desk.
 * Single eligible store → always that id (locked in UI). Otherwise keep preferred if still listed.
 */
export function resolveProfitSelectedSpaceId(input: {
  storeIds: readonly string[];
  preferredId: string | null | undefined;
}): string | null {
  if (input.storeIds.length === 1) {
    return input.storeIds[0] ?? null;
  }
  const preferred =
    typeof input.preferredId === "string" ? input.preferredId.trim() : "";
  if (preferred && input.storeIds.includes(preferred)) {
    return preferred;
  }
  return null;
}

/**
 * Chip toggle for profit desk store pickers.
 * When `lockWhenSingle` and only one store, selecting it again keeps it selected.
 */
export function nextProfitSelectedSpaceId(input: {
  selectedId: string | null;
  spaceId: string;
  storeCount: number;
  lockWhenSingle?: boolean;
}): string | null {
  const spaceId = input.spaceId.trim();
  if (!spaceId) {
    return input.selectedId;
  }
  if (input.lockWhenSingle && input.storeCount === 1) {
    return spaceId;
  }
  return input.selectedId === spaceId ? null : spaceId;
}

/** `yymmdd hh:mm` in local time. */
export function formatProfitCostStamp(date: Date): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${yy}${mm}${dd} ${hh}:${min}`;
}

export function formatProfitCostPeriodValue(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** List meta: applied period `YYYY-MM` → `yy/mm`. */
export function formatProfitCostAppliedYyMm(appliedPeriod: string): string {
  const period = /^(\d{4})-(\d{2})$/.exec(appliedPeriod.trim());
  if (!period) {
    return appliedPeriod.trim();
  }
  return `${period[1].slice(-2)}/${period[2]}`;
}

/** List meta: registration stamp `yymmdd hh:mm` → `yy/mm/dd`. */
export function formatProfitCostRegisteredYyMmDd(stampedAt: string): string {
  const match = /^(\d{2})(\d{2})(\d{2})\s/.exec(stampedAt.trim());
  if (!match) {
    return stampedAt.trim();
  }
  return `${match[1]}/${match[2]}/${match[3]}`;
}

export function formatProfitCostPeriodLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

export function labelForProfitCostPeriod(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return value;
  }
  return formatProfitCostPeriodLabel(Number(match[1]), Number(match[2]));
}

/** Shift a calendar month by `deltaMonths` (may be negative). */
export function shiftProfitCostPeriodMonths(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(index / 12),
    month: (index % 12) + 1,
  };
}

/**
 * Inclusive start `YYYY-MM` for an N-month window ending at the current month.
 * 3개월 → current−2 (e.g. April → February); 12개월 → current−11.
 */
export function profitCostListFilterFromCutoffYm(
  windowMonths: 3 | 12,
  now = new Date(),
): string {
  const back = Math.max(0, windowMonths - 1);
  const shifted = shiftProfitCostPeriodMonths(
    now.getFullYear(),
    now.getMonth() + 1,
    -back,
  );
  return formatProfitCostPeriodValue(shifted.year, shifted.month);
}

/** List-filter month label: `yyyy/mm`. */
export function formatProfitCostListFilterMonthLabel(
  year: number,
  month: number,
): string {
  return `${year}/${String(month).padStart(2, "0")}`;
}

/** Current calendar month as `YYYY-MM`. */
export function currentProfitCostPeriodYm(now = new Date()): string {
  return formatProfitCostPeriodValue(
    now.getFullYear(),
    now.getMonth() + 1,
  );
}

/** True when `value` is a canonical applied-period `YYYY-MM`. */
export function isProfitCostPeriodYm(value: string | null | undefined): boolean {
  return /^(\d{4})-(0[1-9]|1[0-2])$/.test((value ?? "").trim());
}

/**
 * Prefer a shared desk month when it appears in `monthOptions`; otherwise the
 * first option (usually current month).
 */
export function resolveProfitDeskPeriodYm(input: {
  sharedPeriodYm: string | null | undefined;
  monthOptions: readonly Pick<ProfitCostPeriodOption, "value">[];
  fallbackPeriodYm?: string;
}): string {
  const shared = (input.sharedPeriodYm ?? "").trim();
  if (
    isProfitCostPeriodYm(shared) &&
    input.monthOptions.some((option) => option.value === shared)
  ) {
    return shared;
  }
  const fallback = (input.fallbackPeriodYm ?? "").trim();
  if (
    isProfitCostPeriodYm(fallback) &&
    input.monthOptions.some((option) => option.value === fallback)
  ) {
    return fallback;
  }
  return input.monthOptions[0]?.value ?? currentProfitCostPeriodYm();
}

/** `YYYY-MM` from a `month:` list filter; null for `from-3m` / `from-1y`. */
export function monthYmFromProfitCostListPeriodFilter(
  filter: ProfitCostListPeriodFilter,
): string | null {
  if (!filter.startsWith("month:")) {
    return null;
  }
  const ym = filter.slice("month:".length).trim();
  return isProfitCostPeriodYm(ym) ? ym : null;
}

/**
 * Cost-desk list filter from shared YM. Returns null when shared is empty or
 * not in `monthOptions` (range filters stay as-is until a desk writes a month).
 */
export function profitCostListPeriodFilterFromSharedYm(
  sharedPeriodYm: string | null | undefined,
  monthOptions: readonly Pick<ProfitCostPeriodOption, "value">[],
): Extract<ProfitCostListPeriodFilter, `month:${string}`> | null {
  const shared = (sharedPeriodYm ?? "").trim();
  if (
    !isProfitCostPeriodYm(shared) ||
    !monthOptions.some((option) => option.value === shared)
  ) {
    return null;
  }
  return `month:${shared}`;
}

/** Current month first, then 11 prior months (`yyyy/mm`). */
export function listProfitCostListFilterMonthOptions(
  now = new Date(),
): ProfitCostPeriodOption[] {
  const out: ProfitCostPeriodOption[] = [];
  for (let i = 0; i < 12; i += 1) {
    const shifted = shiftProfitCostPeriodMonths(
      now.getFullYear(),
      now.getMonth() + 1,
      -i,
    );
    out.push({
      value: formatProfitCostPeriodValue(shifted.year, shifted.month),
      label: formatProfitCostListFilterMonthLabel(shifted.year, shifted.month),
    });
  }
  return out;
}

export function labelForProfitCostListPeriodFilter(
  filter: ProfitCostListPeriodFilter,
): string {
  if (filter === "from-3m") {
    return PROFIT_COST_LIST_FILTER_FROM_3M_LABEL;
  }
  if (filter === "from-1y") {
    return PROFIT_COST_LIST_FILTER_FROM_1Y_LABEL;
  }
  if (filter.startsWith("month:")) {
    const match = /^(\d{4})-(\d{2})$/.exec(
      filter.slice("month:".length).trim(),
    );
    if (!match) {
      return filter.slice("month:".length);
    }
    return formatProfitCostListFilterMonthLabel(
      Number(match[1]),
      Number(match[2]),
    );
  }
  return PROFIT_COST_LIST_FILTER_FROM_3M_LABEL;
}

export function entryMatchesProfitCostListPeriodFilter(
  appliedPeriod: string,
  filter: ProfitCostListPeriodFilter,
  now = new Date(),
): boolean {
  const period = appliedPeriod.trim();
  if (!/^(\d{4})-(\d{2})$/.test(period)) {
    return false;
  }
  if (filter === "from-3m") {
    return period >= profitCostListFilterFromCutoffYm(3, now);
  }
  if (filter === "from-1y") {
    return period >= profitCostListFilterFromCutoffYm(12, now);
  }
  if (filter.startsWith("month:")) {
    return period === filter.slice("month:".length);
  }
  return false;
}

/**
 * Paid / total cost counts for one store under the list period filter
 * (비용 등록 store chip suffix only).
 */
export function countProfitCostsPaidAndTotalForStorePeriod(
  entries: readonly Pick<
    ProfitCostEntry,
    "spaceId" | "appliedPeriod" | "paymentCompleted"
  >[],
  spaceId: string,
  filter: ProfitCostListPeriodFilter,
  now = new Date(),
): { paid: number; total: number } {
  const id = spaceId.trim();
  let paid = 0;
  let total = 0;
  if (!id) {
    return { paid, total };
  }
  for (const entry of entries) {
    if (entry.spaceId !== id) {
      continue;
    }
    if (
      !entryMatchesProfitCostListPeriodFilter(entry.appliedPeriod, filter, now)
    ) {
      continue;
    }
    total += 1;
    if (entry.paymentCompleted) {
      paid += 1;
    }
  }
  return { paid, total };
}

/** Cost-desk store chip label: `매장명 (결제완료/전체)`. */
export function formatProfitCostStoreChipLabel(
  storeName: string,
  counts: { paid: number; total: number } | null | undefined,
): string {
  const name = storeName.trim() || "매장";
  if (!counts) {
    return name;
  }
  return `${name} (${counts.paid}/${counts.total})`;
}

/** Year/month from `yymmdd hh:mm` stamp (yy → 2000+yy). */
export function parseProfitCostStampYearMonth(
  stampedAt: string,
): { year: number; month: number } | null {
  const match = /^(\d{2})(\d{2})\d{2}\s/.exec(stampedAt.trim());
  if (!match) {
    return null;
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return null;
  }
  return { year: 2000 + Number(match[1]), month };
}

/** Cost-registration year-month (`YYYY-MM`) from stamp. */
export function registrationPeriodFromStamp(stampedAt: string): string | null {
  const parsed = parseProfitCostStampYearMonth(stampedAt);
  if (!parsed) {
    return null;
  }
  return formatProfitCostPeriodValue(parsed.year, parsed.month);
}

/**
 * Applied-period combo for single cost registration.
 * Stamp year Jan–Dec + next-year Jan–Mar, newest first.
 * Falls back to the current local year when the stamp cannot be parsed.
 */
export function listProfitCostPeriodOptions(
  stampedAt: string,
): ProfitCostPeriodOption[] {
  const parsed = parseProfitCostStampYearMonth(stampedAt);
  const year = parsed?.year ?? new Date().getFullYear();
  const out: ProfitCostPeriodOption[] = [];
  const nextYear = year + 1;
  for (let month = 3; month >= 1; month -= 1) {
    out.push({
      value: formatProfitCostPeriodValue(nextYear, month),
      label: formatProfitCostPeriodLabel(nextYear, month),
    });
  }
  for (let month = 12; month >= 1; month -= 1) {
    out.push({
      value: formatProfitCostPeriodValue(year, month),
      label: formatProfitCostPeriodLabel(year, month),
    });
  }
  return out;
}

/** Required cost-form fields shown with (필수) placeholders. */
export type ProfitCostRequiredField =
  | "name"
  | "amount"
  | "taxType"
  | "paymentMethod"
  | "account"
  | "appliedPeriod";

/** Empty required fields for 결제요청 / 결제완료 / 수정완료 validation. */
export function missingProfitCostRequiredFields(input: {
  name: string;
  amount: string;
  taxType: string;
  paymentMethod: string;
  account: string;
  appliedPeriod: string;
}): ProfitCostRequiredField[] {
  const missing: ProfitCostRequiredField[] = [];
  if (!input.name.trim()) {
    missing.push("name");
  }
  if (parseProfitCostAmount(input.amount) == null) {
    missing.push("amount");
  }
  if (!isKnownProfitCostTaxType(input.taxType)) {
    missing.push("taxType");
  }
  if (!isKnownProfitCostPaymentMethod(input.paymentMethod)) {
    missing.push("paymentMethod");
  }
  if (!input.account) {
    missing.push("account");
  }
  if (!input.appliedPeriod) {
    missing.push("appliedPeriod");
  }
  return missing;
}

/**
 * Optional purchase info: empty or any text within length cap.
 * URL format is not required (free-form memo / link / note).
 */
export function isValidOptionalPurchaseLink(raw: string): boolean {
  return raw.trim().length <= PROFIT_COST_PURCHASE_LINK_MAX_LENGTH;
}

/** Trim + length-cap for storage; empty → null. No URL validation. */
export function normalizePurchaseLink(raw: string): string | null {
  const trimmed = raw.trim().slice(0, PROFIT_COST_PURCHASE_LINK_MAX_LENGTH);
  return trimmed || null;
}

/** Trim + length-cap for optional one-line purchase option. */
export function normalizePurchaseOption(raw: string): string | null {
  const trimmed = raw
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH);
  return trimmed || null;
}

/** Desktop cost-list suffix: `: {구매옵션}`. Empty option → null. */
export function formatProfitCostListPurchaseOptionSuffix(
  purchaseOption: string,
): string | null {
  const option = normalizePurchaseOption(purchaseOption);
  return option ? `: ${option}` : null;
}

/** True when the stored purchase value is an http(s) URL with a host. */
export function isPurchaseLinkLike(raw: string): boolean {
  const trimmed = raw.trim().slice(0, PROFIT_COST_PURCHASE_LINK_MAX_LENGTH);
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const url = new URL(trimmed);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Legacy 구매 정보 memos lived in `purchaseLink`.
 * Non-link values move to `purchaseOption` when the option is still empty.
 */
export function migrateLegacyPurchaseMemo(input: {
  purchaseLink: string;
  purchaseOption: string;
}): { purchaseLink: string; purchaseOption: string } {
  const purchaseLink = normalizePurchaseLink(input.purchaseLink) ?? "";
  const purchaseOption = normalizePurchaseOption(input.purchaseOption) ?? "";
  if (purchaseOption || !purchaseLink || isPurchaseLinkLike(purchaseLink)) {
    return { purchaseLink, purchaseOption };
  }
  return {
    purchaseLink: "",
    purchaseOption:
      normalizePurchaseOption(purchaseLink) ??
      purchaseLink.slice(0, PROFIT_COST_PURCHASE_OPTION_MAX_LENGTH),
  };
}

/**
 * Cart open target: only an explicit https:// URL.
 * Free-form purchase info / http / bare hosts → null (cart stays disabled).
 */
export function purchaseInfoHttpHref(raw: string): string | null {
  const trimmed = raw.trim().slice(0, PROFIT_COST_PURCHASE_LINK_MAX_LENGTH);
  if (!trimmed || !/^https:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || !url.hostname) {
      return null;
    }
    const out = url.toString();
    if (out.length > PROFIT_COST_PURCHASE_LINK_MAX_LENGTH) {
      return null;
    }
    return out;
  } catch {
    return null;
  }
}

function sortKo(items: readonly string[]): string[] {
  return [...items].sort((a, b) => a.localeCompare(b, "ko"));
}

export const PROFIT_PL_TABLE_HEADERS = [
  "비용의 종류",
  "금액 (vat제외)",
  "매출 대비 비중",
] as const;

export const PROFIT_PL_DETAIL_TABLE_HEADERS = [
  "비용명칭",
  "금액 (vat제외)",
  "계정 내 비중",
] as const;

export const PROFIT_PL_TOTAL_LABEL = "합계";

export const PROFIT_PL_SALES_INPUT_LABEL = "매출 입력";
export const PROFIT_PL_SALES_PLACEHOLDER = "부가세 제외 총매출 입력";
export const PROFIT_PL_SALES_SAVE_LABEL = "저장";
export const PROFIT_PL_SALES_EDIT_ARIA_LABEL = "매출 수정";
export const PROFIT_PL_SELECT_STORE_MESSAGE = "매장을 선택하세요.";

export function formatProfitPlSalesDisplay(amount: number): string {
  return `₩${formatProfitCostAmountDisplay(amount)}`;
}

/** Paid / unpaid / total amounts for the currently visible cost list. */
export function summarizeProfitCostListAmounts(
  entries: readonly Pick<ProfitCostEntry, "amount" | "paymentCompleted">[],
): { total: number; paid: number; unpaid: number } {
  let paid = 0;
  let unpaid = 0;
  for (const entry of entries) {
    if (entry.paymentCompleted) {
      paid += entry.amount;
    } else {
      unpaid += entry.amount;
    }
  }
  return { total: paid + unpaid, paid, unpaid };
}

/**
 * Owner list footer (multiline, left-aligned in UI):
 * `총합 ₩total` / `완료: ₩paid` / `미결제: ₩unpaid`.
 */
export function formatProfitCostListAmountSummary(
  entries: readonly Pick<ProfitCostEntry, "amount" | "paymentCompleted">[],
): string {
  const { total, paid, unpaid } = summarizeProfitCostListAmounts(entries);
  return [
    `총합 ${formatProfitPlSalesDisplay(total)}`,
    `완료: ${formatProfitPlSalesDisplay(paid)}`,
    `미결제: ${formatProfitPlSalesDisplay(unpaid)}`,
  ].join("\n");
}

export function formatProfitPlSalesModalTitle(
  storeName: string,
  periodLabel: string,
): string {
  return `${storeName.trim() || "매장"} - ${periodLabel} 매출 입력`;
}

export function formatProfitPlAccountDetailTitle(
  storeName: string,
  periodLabel: string,
  account: string,
): string {
  return `${storeName.trim() || "매장"} - ${periodLabel} - ${account}`;
}

export type ProfitPlAccountDetailRow = {
  name: string;
  amountExclVat: number;
  sharePercentLabel: string;
};

export function buildProfitPlAccountDetail(
  entries: readonly ProfitCostEntry[],
  periodYm: string,
  account: string,
): { rows: ProfitPlAccountDetailRow[]; totalExclVat: number } {
  const sumByName = new Map<string, number>();
  let totalExclVat = 0;

  for (const entry of entries) {
    if (
      entry.appliedPeriod !== periodYm ||
      entry.account.trim() !== account
    ) {
      continue;
    }
    const name = entry.name.trim() || "-";
    const exclVat = profitCostAmountExclVat(entry);
    totalExclVat += exclVat;
    sumByName.set(name, (sumByName.get(name) ?? 0) + exclVat);
  }

  const rows: ProfitPlAccountDetailRow[] = [...sumByName.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
    .map(([name, amountExclVat]) => ({
      name,
      amountExclVat,
      sharePercentLabel:
        totalExclVat > 0
          ? `${((amountExclVat / totalExclVat) * 100).toFixed(1)}%`
          : "",
    }));

  return { rows, totalExclVat };
}

export const PROFIT_PL_COST_TABLE_DISCLAIMERS = [
  "금액 수치들은 부가세를 제외한 공급가액 기준입니다.",
  "비용 목록에는 미결제 항목도 포함되어 있습니다.",
  "손익 파악을 위한 간이 자료입니다. 참고 자료로만 활용하세요.",
] as const;

/** Bottom-left text control → account detail for remittance-only costs. */
export const PROFIT_PL_OUTSIDE_TRANSFER_LINK_LABEL = `*${PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER}`;

export function formatProfitPlCostTableTitle(
  storeName: string,
  periodLabel: string,
): string {
  return `${storeName.trim() || "매장"} - ${periodLabel} 비용 정리`;
}

export function formatProfitPlSummaryTitle(
  storeName: string,
  periodLabel: string,
): string {
  return `${storeName.trim() || "매장"} - ${periodLabel} 간이 손익`;
}

/** `{nickname} - yyyy/mm 전체 손익` — periodLabel is already `yyyy/mm`. */
export function formatProfitPlAllStoresSummaryTitle(
  nickname: string,
  periodLabel: string,
): string {
  return `${nickname.trim()} - ${periodLabel} 전체 손익`;
}

/** One-decimal share of part/total, e.g. `45.2%`. Empty when total is 0. */
export function formatProfitPlSharePercentLabel(
  amount: number,
  total: number,
): string {
  if (total === 0) {
    return "";
  }
  return `${((amount / total) * 100).toFixed(1)}%`;
}

/**
 * Indented store detail label under 총매출 / 총비용 / 간이손익.
 * Optional share: `- 매장A 45.2%`.
 */
export function formatProfitPlStoreDetailLabel(
  storeName: string,
  sharePercentLabel?: string,
): string {
  const name = `- ${storeName.trim() || "매장"}`;
  const share = (sharePercentLabel ?? "").trim();
  return share ? `${name} ${share}` : name;
}

export const PROFIT_PL_SUMMARY_ROW_LABELS = {
  totalSales: "총매출",
  totalCost: "총비용",
  simpleProfit: "간이손익",
} as const;

export type ProfitPlStoreAmountRow = {
  spaceId: string;
  storeName: string;
  amount: number;
  /** Share of parent total, e.g. `45.2%` (empty when total is 0). */
  sharePercentLabel: string;
};

/**
 * All-store 간이손익 for the selected period (chip order).
 * Missing sales → ₩0; zero-cost stores still listed as ₩0.
 * Cost rules match {@link buildProfitPlCostBreakdown} (비용외송금·부가세 제외).
 */
export function buildProfitPlAllStoresSummary(input: {
  stores: readonly ProfitCostStoreOption[];
  periodYm: string;
  entriesBySpaceId: Readonly<
    Record<string, readonly ProfitCostEntry[] | undefined>
  >;
  salesBySpaceId: Readonly<
    Record<string, Readonly<Record<string, number>> | undefined>
  >;
}): {
  salesRows: ProfitPlStoreAmountRow[];
  costRows: ProfitPlStoreAmountRow[];
  profitRows: ProfitPlStoreAmountRow[];
  totalSales: number;
  totalCost: number;
  simpleProfit: number;
} {
  const salesRows: ProfitPlStoreAmountRow[] = [];
  const costRows: ProfitPlStoreAmountRow[] = [];
  const profitRows: ProfitPlStoreAmountRow[] = [];
  let totalSales = 0;
  let totalCost = 0;

  for (const store of input.stores) {
    const salesMap = input.salesBySpaceId[store.id];
    const salesRaw = salesMap?.[input.periodYm];
    const sales = typeof salesRaw === "number" ? salesRaw : 0;
    const entries = input.entriesBySpaceId[store.id] ?? [];
    const { totalExclVat } = buildProfitPlCostBreakdown(
      entries,
      input.periodYm,
      sales,
    );
    const profit = sales - totalExclVat;
    salesRows.push({
      spaceId: store.id,
      storeName: store.name,
      amount: sales,
      sharePercentLabel: "",
    });
    costRows.push({
      spaceId: store.id,
      storeName: store.name,
      amount: totalExclVat,
      sharePercentLabel: "",
    });
    profitRows.push({
      spaceId: store.id,
      storeName: store.name,
      amount: profit,
      sharePercentLabel: "",
    });
    totalSales += sales;
    totalCost += totalExclVat;
  }

  const simpleProfit = totalSales - totalCost;
  for (const row of salesRows) {
    row.sharePercentLabel = formatProfitPlSharePercentLabel(
      row.amount,
      totalSales,
    );
  }
  for (const row of costRows) {
    row.sharePercentLabel = formatProfitPlSharePercentLabel(
      row.amount,
      totalCost,
    );
  }
  return {
    salesRows,
    costRows,
    profitRows,
    totalSales,
    totalCost,
    simpleProfit,
  };
}

export function formatProfitPlSignedWonDisplay(amount: number): string {
  if (amount < 0) {
    return `-₩${formatProfitCostAmountDisplay(Math.abs(amount))}`;
  }
  return `₩${formatProfitCostAmountDisplay(amount)}`;
}

export type ProfitPlCostBreakdownRow = {
  account: string;
  amountExclVat: number;
  salesShareLabel: string;
};

/**
 * Supply value excluding 10% VAT.
 * `과세` → rounded `amount / 1.1`; `비과세` / `해당없음` → `amount` as-is.
 */
export function profitCostAmountExclVat(
  entry: Pick<ProfitCostEntry, "amount" | "taxType">,
): number {
  if (entry.taxType === "비과세" || entry.taxType === "해당없음") {
    return entry.amount;
  }
  return Math.round(entry.amount / 1.1);
}

/**
 * Aggregate registered costs (both paid and unpaid) for `periodYm` by account,
 * ordered by the account combo-box list.
 * Remittance-only accounts ({@link PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER}) are
 * omitted from rows and 총비용.
 */
export function buildProfitPlCostBreakdown(
  entries: readonly ProfitCostEntry[],
  periodYm: string,
  salesExclVat?: number | null,
): {
  rows: ProfitPlCostBreakdownRow[];
  totalExclVat: number;
  totalSalesShareLabel: string;
} {
  const sumByAccount = new Map<string, number>();
  for (const entry of entries) {
    if (entry.appliedPeriod !== periodYm) {
      continue;
    }
    const account = entry.account.trim();
    if (!account || isProfitCostExcludedFromSimplePlTotal(account)) {
      continue;
    }
    const prev = sumByAccount.get(account) ?? 0;
    sumByAccount.set(account, prev + profitCostAmountExclVat(entry));
  }

  const hasValidSales = typeof salesExclVat === "number" && salesExclVat > 0;
  const formatShare = (amount: number): string =>
    hasValidSales ? `${((amount / salesExclVat) * 100).toFixed(1)}%` : "";

  const orderedAccounts = listProfitCostAccounts().filter(
    (account) => !isProfitCostExcludedFromSimplePlTotal(account),
  );
  const seen = new Set<string>();
  const rows: ProfitPlCostBreakdownRow[] = [];
  let totalExclVat = 0;

  for (const account of orderedAccounts) {
    const amountExclVat = sumByAccount.get(account) ?? 0;
    seen.add(account);
    totalExclVat += amountExclVat;
    rows.push({
      account,
      amountExclVat,
      salesShareLabel: formatShare(amountExclVat),
    });
  }

  for (const [account, amountExclVat] of sumByAccount.entries()) {
    if (seen.has(account) || isProfitCostExcludedFromSimplePlTotal(account)) {
      continue;
    }
    totalExclVat += amountExclVat;
    rows.push({
      account,
      amountExclVat,
      salesShareLabel: formatShare(amountExclVat),
    });
  }

  return {
    rows,
    totalExclVat,
    totalSalesShareLabel: formatShare(totalExclVat),
  };
}
