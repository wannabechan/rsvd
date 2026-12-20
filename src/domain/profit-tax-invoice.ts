/**
 * Pure Hometax evidence spreadsheet format detection & validation.
 * Keep free of React/Next/DOM.
 */

import type {
  ProfitCostEntry,
  ProfitTaxInvoiceUploadSlotKey,
} from "@/domain/profit-management";

/** Local KRW grouping so node:test can load this file without path aliases. */
function formatEvidenceAmountDisplay(amount: number): string {
  const rounded = Math.round(amount);
  if (!Number.isFinite(rounded)) {
    return "0";
  }
  return String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function normalizeHeaderCell(value: unknown): string {
  return String(value ?? "")
    .replace(/[\s\r\n]+/g, "")
    .trim();
}

function rowHasAny(cells: readonly string[], candidates: readonly string[]): boolean {
  return cells.some((cell) => candidates.includes(cell));
}

function findColumnIndex(
  cells: readonly string[],
  candidates: readonly string[],
): number {
  return cells.findIndex((cell) => candidates.includes(cell));
}

const TAX_DATE_HEADERS = ["작성일자", "발급일자", "거래일자"] as const;
const TAX_SUPPLIER_BIZREG_HEADERS = [
  "공급자사업자등록번호",
  "공급자등록번호",
] as const;
const TAX_AMOUNT_HEADERS = ["합계금액", "공급가액"] as const;
const TAX_VAT_HEADERS = ["세액", "부가세"] as const;
const TAX_CATEGORY_HEADERS = ["전자세금계산서분류", "분류"] as const;

const CASH_DATE_HEADERS = ["매입일시", "거래일시", "거래일자"] as const;
const CASH_MERCHANT_BIZREG_HEADERS = [
  "가맹점사업자번호",
  "가맹점사업자등록번호",
] as const;
const CASH_AMOUNT_HEADERS = [
  "매입금액",
  "거래금액",
  "합계금액",
  "결제금액",
] as const;

/**
 * Inspects the top rows of a Hometax spreadsheet and returns whether its
 * structure matches the expected evidence type (`taxInvoice`, `invoice`, or `cashReceipt`).
 * Uses dynamic header scanning + column aliases so minor layout shifts still pass,
 * while wrong-slot or unrelated files are rejected.
 */
export function validateHometaxEvidenceRows(
  rows: readonly (readonly unknown[])[],
  expectedSlot: ProfitTaxInvoiceUploadSlotKey,
): boolean {
  if (!Array.isArray(rows) || rows.length === 0) {
    return false;
  }

  const scanLimit = Math.min(rows.length, 20);

  if (expectedSlot === "cashReceipt") {
    for (let r = 0; r < scanLimit; r += 1) {
      const cells = (rows[r] ?? []).map(normalizeHeaderCell);
      if (rowHasAny(cells, TAX_SUPPLIER_BIZREG_HEADERS)) {
        return false;
      }
      if (
        rowHasAny(cells, CASH_DATE_HEADERS) &&
        rowHasAny(cells, CASH_MERCHANT_BIZREG_HEADERS) &&
        rowHasAny(cells, CASH_AMOUNT_HEADERS)
      ) {
        return true;
      }
    }
    return false;
  }

  // taxInvoice or invoice
  let headerRowIndex = -1;
  let headerCells: string[] = [];
  for (let r = 0; r < scanLimit; r += 1) {
    const cells = (rows[r] ?? []).map(normalizeHeaderCell);
    if (
      rowHasAny(cells, TAX_DATE_HEADERS) &&
      rowHasAny(cells, TAX_SUPPLIER_BIZREG_HEADERS) &&
      rowHasAny(cells, TAX_AMOUNT_HEADERS)
    ) {
      headerRowIndex = r;
      headerCells = cells;
      break;
    }
  }

  if (headerRowIndex < 0) {
    return false;
  }

  const hasVatColumn = rowHasAny(headerCells, TAX_VAT_HEADERS);
  const categoryIdx = findColumnIndex(headerCells, TAX_CATEGORY_HEADERS);
  let sampleCategory = "";
  if (categoryIdx >= 0) {
    for (
      let r = headerRowIndex + 1;
      r < Math.min(rows.length, headerRowIndex + 10);
      r += 1
    ) {
      const raw = normalizeHeaderCell(rows[r]?.[categoryIdx]);
      if (raw) {
        sampleCategory = raw;
        break;
      }
    }
  }

  if (expectedSlot === "taxInvoice") {
    if (!hasVatColumn) {
      return false;
    }
    if (sampleCategory && sampleCategory === "계산서") {
      return false;
    }
    return true;
  }

  // expectedSlot === "invoice" (계산서: 면세, 세액 컬럼 없음)
  if (hasVatColumn) {
    return false;
  }
  if (sampleCategory && sampleCategory.includes("세금계산서")) {
    return false;
  }
  return true;
}

export const HOMETAX_EVIDENCE_SLOT_KEYS = [
  "taxInvoice",
  "invoice",
  "cashReceipt",
] as const satisfies readonly ProfitTaxInvoiceUploadSlotKey[];

/** Per-file client parse limit (spreadsheet stays in the browser). */
export const HOMETAX_EVIDENCE_MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Total size across one multi-select pick. */
export const HOMETAX_EVIDENCE_MAX_BATCH_BYTES = 30 * 1024 * 1024;
/** Max files in one multi-select pick (3 kinds + a couple of extras). */
export const HOMETAX_EVIDENCE_MAX_BATCH_FILES = 5;
/** Cap sheet rows kept after client parse (DoS / memory). */
export const HOMETAX_EVIDENCE_MAX_SHEET_ROWS = 5_000;
/** Cap parsed evidence records per workbook. */
export const HOMETAX_EVIDENCE_MAX_RECORDS = 2_000;

/**
 * Detect which upload slot a sheet matches. Returns null when none or more
 * than one slot would accept the same rows (ambiguous).
 */
export function detectHometaxEvidenceSlot(
  rows: readonly (readonly unknown[])[],
): ProfitTaxInvoiceUploadSlotKey | null {
  const matches = HOMETAX_EVIDENCE_SLOT_KEYS.filter((key) =>
    validateHometaxEvidenceRows(rows, key),
  );
  return matches.length === 1 ? matches[0]! : null;
}

export type HometaxEvidenceBatchAssignResult = {
  /** Unique exact matches: slot → index into the detections array. */
  assignments: Partial<Record<ProfitTaxInvoiceUploadSlotKey, number>>;
  /** Kinds that appeared 2+ times — do not fill these slots. */
  duplicateSlots: ProfitTaxInvoiceUploadSlotKey[];
  /** Indices with no exact single-slot match. */
  unmatchedIndices: number[];
};

/**
 * Route a multi-file pick onto the three evidence slots.
 * Same kind twice or more → that kind is rejected (listed in `duplicateSlots`)
 * and never assigned.
 */
export function assignHometaxEvidenceBatchSlots(
  detections: readonly (ProfitTaxInvoiceUploadSlotKey | null)[],
): HometaxEvidenceBatchAssignResult {
  const bySlot: Record<ProfitTaxInvoiceUploadSlotKey, number[]> = {
    taxInvoice: [],
    invoice: [],
    cashReceipt: [],
  };
  const unmatchedIndices: number[] = [];
  detections.forEach((slot, index) => {
    if (!slot) {
      unmatchedIndices.push(index);
      return;
    }
    bySlot[slot].push(index);
  });

  const assignments: Partial<Record<ProfitTaxInvoiceUploadSlotKey, number>> =
    {};
  const duplicateSlots: ProfitTaxInvoiceUploadSlotKey[] = [];
  for (const key of HOMETAX_EVIDENCE_SLOT_KEYS) {
    const indices = bySlot[key];
    if (indices.length === 1) {
      assignments[key] = indices[0]!;
    } else if (indices.length >= 2) {
      duplicateSlots.push(key);
    }
  }
  return { assignments, duplicateSlots, unmatchedIndices };
}

/** True when a multi-select batch exceeds count or total-byte limits. */
export function isHometaxEvidenceBatchOverLimit(input: {
  fileCount: number;
  totalBytes: number;
}): boolean {
  return (
    input.fileCount > HOMETAX_EVIDENCE_MAX_BATCH_FILES ||
    input.totalBytes > HOMETAX_EVIDENCE_MAX_BATCH_BYTES
  );
}

const TAX_VENDOR_HEADERS = ["상호", "공급자상호", "거래처명"] as const;
const CASH_VENDOR_HEADERS = ["가맹점명", "상호", "거래처명"] as const;

export type HometaxEvidenceRecord = {
  id: string;
  kind: ProfitTaxInvoiceUploadSlotKey;
  /** `YYYY-MM` derived from 작성일자 (taxInvoice/invoice) or 매입일시 (cashReceipt). */
  appliedPeriod: string;
  /** Digits only (empty if unavailable). */
  businessRegistrationNumber: string;
  /** Integer KRW total amount. */
  amount: number;
  /** Vendor / merchant name for disambiguation when bizreg is omitted. */
  vendorName: string;
};

export type ProfitEvidenceMatchStatus =
  | "card"
  | "notApplicable"
  | "taxInvoice"
  | "invoice"
  | "cashReceipt"
  | "taxInvoiceTaxMismatch"
  | "invoiceTaxMismatch"
  | "missing";

export type ProfitEvidenceTone = "muted" | "success" | "warning" | "danger";

export type ProfitCostEvidenceAnalysisItem = {
  entryId: string;
  status: ProfitEvidenceMatchStatus;
  label: string;
  tone: ProfitEvidenceTone;
  passed: boolean;
  /** True when one evidence covers 2+ costs, or one cost covers 2+ evidence. */
  splitMatched: boolean;
  /**
   * Digits-only bizreg from matched evidence when all matched records share one.
   * Used to backfill empty cost `businessRegistrationNumber` after analysis.
   */
  suggestedBusinessRegistrationNumber?: string;
};

export type ProfitCostEvidenceAnalysisResult = {
  totalCount: number;
  passedCount: number;
  failedCount: number;
  byEntryId: Record<string, ProfitCostEvidenceAnalysisItem>;
  /** Upload evidence rows still unused after the final analysis pass. */
  unusedRecords: HometaxEvidenceRecord[];
};

const EVIDENCE_STATUS_META: Record<
  ProfitEvidenceMatchStatus,
  { label: string; tone: ProfitEvidenceTone; passed: boolean }
> = {
  card: { label: "카드결제 건", tone: "muted", passed: true },
  notApplicable: { label: "해당없음", tone: "muted", passed: true },
  taxInvoice: { label: "세금계산서 발행", tone: "success", passed: true },
  invoice: { label: "계산서 발행", tone: "success", passed: true },
  cashReceipt: { label: "매입지출증빙 발행", tone: "success", passed: true },
  taxInvoiceTaxMismatch: {
    label: "세금계산서 확인 (과세/비과세 불일치)",
    tone: "warning",
    passed: true,
  },
  invoiceTaxMismatch: {
    label: "계산서 확인 (과세/비과세 불일치)",
    tone: "warning",
    passed: true,
  },
  missing: { label: "증빙 누락", tone: "danger", passed: false },
};

/** List sort after analysis: missing → tax → tax mismatch → invoice → … */
const EVIDENCE_STATUS_SORT_ORDER: Record<ProfitEvidenceMatchStatus, number> = {
  missing: 0,
  taxInvoice: 1,
  taxInvoiceTaxMismatch: 2,
  invoice: 3,
  invoiceTaxMismatch: 4,
  cashReceipt: 5,
  card: 6,
  notApplicable: 7,
};

/** Amount tolerance (KRW) for Pass 1 and Pass 2 (AI) evidence matching. */
export const PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW = 100;

export const PROFIT_EVIDENCE_SPLIT_MATCH_SUFFIX = " · 분할매칭";

export const PROFIT_EVIDENCE_UNMATCHED_EXCLUDE_LABEL = "매칭제외";

export const PROFIT_TAX_INVOICE_ANALYSIS_DISCLAIMER =
  "※ 입력 내용 및 자료의 정확도에 따라 분석 결과에 오차가 있을 수 있습니다.";

export function formatProfitEvidencePrimaryProgressLabel(
  percent: number,
): string {
  return `1차분석 (${Math.max(0, Math.min(100, Math.round(percent)))}%)`;
}

export function formatProfitEvidenceAiProgressLabel(percent: number): string {
  return `AI분석 (${Math.max(0, Math.min(100, Math.round(percent)))}%)`;
}

export function formatProfitEvidenceStatusLabel(
  item: Pick<ProfitCostEvidenceAnalysisItem, "label" | "splitMatched">,
): string {
  return item.splitMatched
    ? `${item.label}${PROFIT_EVIDENCE_SPLIT_MATCH_SUFFIX}`
    : item.label;
}

export function labelForHometaxEvidenceKind(
  kind: ProfitTaxInvoiceUploadSlotKey,
): string {
  switch (kind) {
    case "taxInvoice":
      return "세금계산서";
    case "invoice":
      return "계산서";
    case "cashReceipt":
      return "매입지출증빙";
  }
}

/** Unmatched upload row L1: `{vendor} ₩{amount} ({kind})`. */
export function formatHometaxEvidenceUnmatchedPrimaryLine(
  record: Pick<HometaxEvidenceRecord, "vendorName" | "amount" | "kind">,
): string {
  const vendor = record.vendorName.trim() || "상호미상";
  return `${vendor} ₩${formatEvidenceAmountDisplay(record.amount)} (${labelForHometaxEvidenceKind(record.kind)})`;
}

/**
 * Stable-sort cost rows by evidence status order; within the same status keep
 * the incoming list order (already newest-applied-period first, etc.).
 */
export function sortProfitCostEntriesForEvidenceAnalysis(
  entries: readonly ProfitCostEntry[],
  byEntryId: Readonly<Record<string, ProfitCostEvidenceAnalysisItem>>,
): ProfitCostEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const statusA = byEntryId[a.entry.id]?.status;
      const statusB = byEntryId[b.entry.id]?.status;
      const orderA =
        statusA != null ? EVIDENCE_STATUS_SORT_ORDER[statusA] : 999;
      const orderB =
        statusB != null ? EVIDENCE_STATUS_SORT_ORDER[statusB] : 999;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return a.index - b.index;
    })
    .map(({ entry }) => entry);
}

function amountsWithinTolerance(
  left: number,
  right: number,
  toleranceKrw: number,
): boolean {
  return Math.abs(left - right) <= toleranceKrw;
}

const EVIDENCE_SUBSET_SEARCH_MAX = 12;

/**
 * Finds a subset of ≥2 evidence records whose amounts sum to `targetAmount`
 * within `toleranceKrw`. Prefers smaller absolute diff, then fewer records.
 */
function findEvidenceSubsetForAmount(
  pool: readonly HometaxEvidenceRecord[],
  targetAmount: number,
  toleranceKrw: number,
): HometaxEvidenceRecord[] | null {
  if (pool.length < 2) {
    return null;
  }
  const candidates = pool.slice(0, EVIDENCE_SUBSET_SEARCH_MAX);
  const n = candidates.length;
  let best: HometaxEvidenceRecord[] | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  let bestSize = Number.POSITIVE_INFINITY;

  const limit = 1 << n;
  for (let mask = 0; mask < limit; mask += 1) {
    let bitCount = 0;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      if ((mask & (1 << i)) !== 0) {
        bitCount += 1;
        sum += candidates[i]!.amount;
      }
    }
    if (bitCount < 2) {
      continue;
    }
    const diff = Math.abs(sum - targetAmount);
    if (diff > toleranceKrw) {
      continue;
    }
    if (diff < bestDiff || (diff === bestDiff && bitCount < bestSize)) {
      const subset: HometaxEvidenceRecord[] = [];
      for (let i = 0; i < n; i += 1) {
        if ((mask & (1 << i)) !== 0) {
          subset.push(candidates[i]!);
        }
      }
      best = subset;
      bestDiff = diff;
      bestSize = bitCount;
    }
  }
  return best;
}

function resolveStatusForMatchedRecords(
  entry: ProfitCostEntry,
  matchedRecords: readonly HometaxEvidenceRecord[],
): ProfitEvidenceMatchStatus {
  if (matchedRecords.length === 0) {
    return "missing";
  }
  const kindOrder = preferredKindsForEntry(entry);
  for (const kind of kindOrder) {
    if (matchedRecords.some((rec) => rec.kind === kind)) {
      return resolveStatusForMatchedRecord(entry, kind);
    }
  }
  return resolveStatusForMatchedRecord(entry, matchedRecords[0]!.kind);
}

export type ProfitEvidenceAiMatch = {
  entryId: string;
  recordId: string;
  confidence?: number;
};

export type ProfitCostEvidencePass1Output = {
  result: ProfitCostEvidenceAnalysisResult;
  unmatchedEntries: ProfitCostEntry[];
  unusedRecords: HometaxEvidenceRecord[];
};

export function formatProfitEvidenceAnalysisSummary(
  result: Pick<
    ProfitCostEvidenceAnalysisResult,
    "totalCount" | "passedCount" | "failedCount"
  >,
): string {
  return `비용 ${result.totalCount}건 분석 : 분석 ${result.passedCount}건, 실패 ${result.failedCount}건`;
}

function normalizeBizRegDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

function parseAmountKrw(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value);
  }
  const cleaned = String(value ?? "")
    .replace(/[^\d.-]/g, "")
    .trim();
  if (!cleaned) {
    return 0;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function parseAppliedPeriodYYYYMM(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value) && value > 20000) {
    // Excel serial date (days since 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000;
    const d = new Date(utcMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }
  const text = String(value ?? "").trim();
  if (!text) {
    return "";
  }
  const sepMatch = text.match(/(20\d{2})[-./](\d{1,2})/);
  if (sepMatch) {
    return `${sepMatch[1]}-${sepMatch[2]!.padStart(2, "0")}`;
  }
  const compactMatch = text.match(/(20\d{2})(0[1-9]|1[0-2])\d{2}/);
  if (compactMatch) {
    return `${compactMatch[1]}-${compactMatch[2]}`;
  }
  return "";
}

function normalizeNameForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s()[\]{}.,\-_/·주식회사(주)]+/g, "")
    .trim();
}

function namesLikelyMatch(entryName: string, vendorName: string): boolean {
  const a = normalizeNameForMatch(entryName);
  const b = normalizeNameForMatch(vendorName);
  if (a.length < 2 || b.length < 2) {
    return false;
  }
  return a.includes(b) || b.includes(a);
}

/**
 * Parses normalized evidence records from a validated Hometax spreadsheet's rows.
 */
export function parseHometaxEvidenceRows(
  rows: readonly (readonly unknown[])[],
  kind: ProfitTaxInvoiceUploadSlotKey,
): HometaxEvidenceRecord[] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }

  const scanLimit = Math.min(rows.length, 20);
  const dateHeaders =
    kind === "cashReceipt" ? CASH_DATE_HEADERS : TAX_DATE_HEADERS;
  const bizRegHeaders =
    kind === "cashReceipt"
      ? CASH_MERCHANT_BIZREG_HEADERS
      : TAX_SUPPLIER_BIZREG_HEADERS;
  const amountHeaders =
    kind === "cashReceipt" ? CASH_AMOUNT_HEADERS : TAX_AMOUNT_HEADERS;
  const vendorHeaders =
    kind === "cashReceipt" ? CASH_VENDOR_HEADERS : TAX_VENDOR_HEADERS;

  let headerRowIndex = -1;
  let headerCells: string[] = [];
  for (let r = 0; r < scanLimit; r += 1) {
    const cells = (rows[r] ?? []).map(normalizeHeaderCell);
    if (
      rowHasAny(cells, dateHeaders) &&
      rowHasAny(cells, bizRegHeaders) &&
      rowHasAny(cells, amountHeaders)
    ) {
      headerRowIndex = r;
      headerCells = cells;
      break;
    }
  }

  if (headerRowIndex < 0) {
    return [];
  }

  const dateIdx = findColumnIndex(headerCells, dateHeaders);
  const bizRegIdx = findColumnIndex(headerCells, bizRegHeaders);
  const amountIdx = findColumnIndex(headerCells, amountHeaders);
  const vendorIdx = findColumnIndex(headerCells, vendorHeaders);

  const rowEnd = Math.min(rows.length, headerRowIndex + 1 + HOMETAX_EVIDENCE_MAX_SHEET_ROWS);
  const records: HometaxEvidenceRecord[] = [];
  for (let r = headerRowIndex + 1; r < rowEnd; r += 1) {
    if (records.length >= HOMETAX_EVIDENCE_MAX_RECORDS) {
      break;
    }
    const row = rows[r];
    if (!row || row.length === 0) {
      continue;
    }
    const appliedPeriod = parseAppliedPeriodYYYYMM(row[dateIdx]);
    if (!appliedPeriod) {
      continue;
    }
    const amount = parseAmountKrw(row[amountIdx]);
    if (amount <= 0) {
      continue;
    }
    const businessRegistrationNumber = normalizeBizRegDigits(row[bizRegIdx]);
    const vendorName =
      vendorIdx >= 0 ? String(row[vendorIdx] ?? "").trim() : "";

    records.push({
      id: `${kind}:${r}`,
      kind,
      appliedPeriod,
      businessRegistrationNumber,
      amount,
      vendorName,
    });
  }

  return records;
}

function sharedBizRegFromRecords(
  matchedRecords: readonly HometaxEvidenceRecord[],
): string {
  const regs = new Set<string>();
  for (const rec of matchedRecords) {
    const digits = normalizeBizRegDigits(rec.businessRegistrationNumber);
    if (digits) {
      regs.add(digits);
    }
  }
  return regs.size === 1 ? [...regs][0]! : "";
}

function buildAnalysisItem(
  entryId: string,
  status: ProfitEvidenceMatchStatus,
  options?: {
    splitMatched?: boolean;
    matchedRecords?: readonly HometaxEvidenceRecord[];
  },
): ProfitCostEvidenceAnalysisItem {
  const meta = EVIDENCE_STATUS_META[status];
  const suggested = options?.matchedRecords
    ? sharedBizRegFromRecords(options.matchedRecords)
    : "";
  return {
    entryId,
    status,
    label: meta.label,
    tone: meta.tone,
    passed: meta.passed,
    splitMatched: options?.splitMatched === true,
    ...(suggested
      ? { suggestedBusinessRegistrationNumber: suggested }
      : {}),
  };
}

/** Empty-bizreg cost rows that can be backfilled from a confident evidence match. */
export function listProfitEvidenceBizRegFills(
  entries: readonly ProfitCostEntry[],
  result: Pick<ProfitCostEvidenceAnalysisResult, "byEntryId">,
): Array<{
  entryId: string;
  spaceId: string;
  businessRegistrationNumber: string;
}> {
  const out: Array<{
    entryId: string;
    spaceId: string;
    businessRegistrationNumber: string;
  }> = [];
  for (const entry of entries) {
    if (normalizeBizRegDigits(entry.businessRegistrationNumber)) {
      continue;
    }
    if (entry.paymentCompleted) {
      continue;
    }
    const item = result.byEntryId[entry.id];
    if (!item?.passed || !item.suggestedBusinessRegistrationNumber) {
      continue;
    }
    if (
      item.status === "card" ||
      item.status === "notApplicable" ||
      item.status === "missing"
    ) {
      continue;
    }
    out.push({
      entryId: entry.id,
      spaceId: entry.spaceId,
      businessRegistrationNumber: item.suggestedBusinessRegistrationNumber,
    });
  }
  return out;
}

function resolveStatusForMatchedRecord(
  entry: ProfitCostEntry,
  recordKind: ProfitTaxInvoiceUploadSlotKey,
): ProfitEvidenceMatchStatus {
  if (recordKind === "cashReceipt") {
    return "cashReceipt";
  }
  if (recordKind === "taxInvoice") {
    return entry.taxType === "비과세" ? "taxInvoiceTaxMismatch" : "taxInvoice";
  }
  // recordKind === "invoice"
  return entry.taxType === "과세" ? "invoiceTaxMismatch" : "invoice";
}

function preferredKindsForEntry(
  entry: ProfitCostEntry,
): readonly ProfitTaxInvoiceUploadSlotKey[] {
  if (entry.taxType === "과세") {
    return ["taxInvoice", "cashReceipt", "invoice"];
  }
  if (entry.taxType === "비과세") {
    return ["invoice", "cashReceipt", "taxInvoice"];
  }
  return ["taxInvoice", "invoice", "cashReceipt"];
}

/**
 * Pass 1 (deterministic code logic) matching.
 * Amounts may differ by up to {@link PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW}.
 * Returns the Pass 1 analysis result along with remaining unmatched entries
 * and unused Hometax records that can optionally be sent to Pass 2 (AI).
 */
export function analyzeProfitCostEvidencePass1(
  entries: readonly ProfitCostEntry[],
  records: readonly HometaxEvidenceRecord[],
): ProfitCostEvidencePass1Output {
  const byEntryId: Record<string, ProfitCostEvidenceAnalysisItem> = {};
  const usedRecordIds = new Set<string>();

  const pendingWithBizReg: ProfitCostEntry[] = [];
  const pendingWithoutBizReg: ProfitCostEntry[] = [];

  // 1. Skip 해당없음 (not evidence-match targets); card payments pass.
  for (const entry of entries) {
    if (entry.taxType === "해당없음") {
      byEntryId[entry.id] = buildAnalysisItem(entry.id, "notApplicable");
      continue;
    }
    if (entry.paymentMethod === "카드결제") {
      byEntryId[entry.id] = buildAnalysisItem(entry.id, "card");
      continue;
    }
    const bizReg = normalizeBizRegDigits(entry.businessRegistrationNumber);
    if (bizReg.length > 0) {
      pendingWithBizReg.push(entry);
    } else {
      pendingWithoutBizReg.push(entry);
    }
  }

  // 2A. 1:1 match (bizreg + appliedPeriod + amount within tolerance)
  const unmatchedWithBizReg: ProfitCostEntry[] = [];
  for (const entry of pendingWithBizReg) {
    const bizReg = normalizeBizRegDigits(entry.businessRegistrationNumber);
    const kindOrder = preferredKindsForEntry(entry);
    let matched: HometaxEvidenceRecord | null = null;

    for (const kind of kindOrder) {
      const candidate = records.find(
        (rec) =>
          !usedRecordIds.has(rec.id) &&
          rec.kind === kind &&
          rec.businessRegistrationNumber === bizReg &&
          rec.appliedPeriod === entry.appliedPeriod &&
          amountsWithinTolerance(
            rec.amount,
            entry.amount,
            PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
          ),
      );
      if (candidate) {
        matched = candidate;
        break;
      }
    }

    if (matched) {
      usedRecordIds.add(matched.id);
      byEntryId[entry.id] = buildAnalysisItem(
        entry.id,
        resolveStatusForMatchedRecord(entry, matched.kind),
        { matchedRecords: [matched] },
      );
    } else {
      unmatchedWithBizReg.push(entry);
    }
  }

  // 2B. Monthly sum match for same (bizreg, appliedPeriod) with >= 2 entries
  const groupedByBizPeriod = new Map<string, ProfitCostEntry[]>();
  for (const entry of unmatchedWithBizReg) {
    const bizReg = normalizeBizRegDigits(entry.businessRegistrationNumber);
    const key = `${bizReg}::${entry.appliedPeriod}`;
    const list = groupedByBizPeriod.get(key);
    if (list) {
      list.push(entry);
    } else {
      groupedByBizPeriod.set(key, [entry]);
    }
  }

  for (const group of groupedByBizPeriod.values()) {
    if (group.length < 2) {
      continue;
    }
    const bizReg = normalizeBizRegDigits(group[0]!.businessRegistrationNumber);
    const period = group[0]!.appliedPeriod;
    const sumAmount = group.reduce((acc, item) => acc + item.amount, 0);
    const candidate = records.find(
      (rec) =>
        !usedRecordIds.has(rec.id) &&
        rec.businessRegistrationNumber === bizReg &&
        rec.appliedPeriod === period &&
        amountsWithinTolerance(
          rec.amount,
          sumAmount,
          PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
        ),
    );
    if (candidate) {
      usedRecordIds.add(candidate.id);
      for (const entry of group) {
        byEntryId[entry.id] = buildAnalysisItem(
          entry.id,
          resolveStatusForMatchedRecord(entry, candidate.kind),
          { splitMatched: true, matchedRecords: [candidate] },
        );
      }
    }
  }

  // 2C. Reverse split: one cost ↔ 2+ evidence (same bizreg + appliedPeriod, sum within tolerance)
  for (const entry of unmatchedWithBizReg) {
    if (byEntryId[entry.id]) {
      continue;
    }
    const bizReg = normalizeBizRegDigits(entry.businessRegistrationNumber);
    const pool = records.filter(
      (rec) =>
        !usedRecordIds.has(rec.id) &&
        rec.businessRegistrationNumber === bizReg &&
        rec.appliedPeriod === entry.appliedPeriod,
    );
    const subset = findEvidenceSubsetForAmount(
      pool,
      entry.amount,
      PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
    );
    if (!subset) {
      continue;
    }
    for (const rec of subset) {
      usedRecordIds.add(rec.id);
    }
    byEntryId[entry.id] = buildAnalysisItem(
      entry.id,
      resolveStatusForMatchedRecords(entry, subset),
      { splitMatched: true, matchedRecords: subset },
    );
  }

  // 3. High-confidence match for entries without bizreg
  for (const entry of pendingWithoutBizReg) {
    const candidates = records.filter(
      (rec) =>
        !usedRecordIds.has(rec.id) &&
        rec.appliedPeriod === entry.appliedPeriod &&
        amountsWithinTolerance(
          rec.amount,
          entry.amount,
          PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
        ),
    );

    let chosen: HometaxEvidenceRecord | null = null;
    if (candidates.length === 1) {
      chosen = candidates[0]!;
    } else if (candidates.length > 1) {
      // Narrow by expected evidence kind first
      const expectedKinds: ProfitTaxInvoiceUploadSlotKey[] =
        entry.taxType === "과세"
          ? entry.paymentMethod === "현금결제"
            ? ["taxInvoice", "cashReceipt"]
            : ["taxInvoice"]
          : entry.taxType === "비과세"
            ? entry.paymentMethod === "현금결제"
              ? ["invoice", "cashReceipt"]
              : ["invoice"]
            : [];
      const byKind =
        expectedKinds.length > 0
          ? candidates.filter((rec) => expectedKinds.includes(rec.kind))
          : [];
      if (byKind.length === 1) {
        chosen = byKind[0]!;
      } else {
        const pool = byKind.length > 0 ? byKind : candidates;
        const byName = pool.filter((rec) =>
          namesLikelyMatch(entry.name, rec.vendorName),
        );
        if (byName.length === 1) {
          chosen = byName[0]!;
        }
      }
    }

    if (chosen) {
      usedRecordIds.add(chosen.id);
      byEntryId[entry.id] = buildAnalysisItem(
        entry.id,
        resolveStatusForMatchedRecord(entry, chosen.kind),
        { matchedRecords: [chosen] },
      );
    }
  }

  // 3B. No-bizreg reverse split when vendor name + month + unique subset sum is clear
  for (const entry of pendingWithoutBizReg) {
    if (byEntryId[entry.id]) {
      continue;
    }
    const nameMatched = records.filter(
      (rec) =>
        !usedRecordIds.has(rec.id) &&
        rec.appliedPeriod === entry.appliedPeriod &&
        normalizeBizRegDigits(rec.businessRegistrationNumber).length > 0 &&
        namesLikelyMatch(entry.name, rec.vendorName),
    );
    if (nameMatched.length < 2) {
      continue;
    }

    const byBizReg = new Map<string, HometaxEvidenceRecord[]>();
    for (const rec of nameMatched) {
      const bizReg = normalizeBizRegDigits(rec.businessRegistrationNumber);
      const list = byBizReg.get(bizReg);
      if (list) {
        list.push(rec);
      } else {
        byBizReg.set(bizReg, [rec]);
      }
    }

    const viableSubsets: HometaxEvidenceRecord[][] = [];
    for (const pool of byBizReg.values()) {
      const subset = findEvidenceSubsetForAmount(
        pool,
        entry.amount,
        PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
      );
      if (subset) {
        viableSubsets.push(subset);
      }
    }
    if (viableSubsets.length !== 1) {
      continue;
    }
    const subset = viableSubsets[0]!;
    for (const rec of subset) {
      usedRecordIds.add(rec.id);
    }
    byEntryId[entry.id] = buildAnalysisItem(
      entry.id,
      resolveStatusForMatchedRecords(entry, subset),
      { splitMatched: true, matchedRecords: subset },
    );
  }

  // 4. Mark any remaining entries as missing
  let passedCount = 0;
  let failedCount = 0;
  const unmatchedEntries: ProfitCostEntry[] = [];
  for (const entry of entries) {
    if (!byEntryId[entry.id]) {
      byEntryId[entry.id] = buildAnalysisItem(entry.id, "missing");
      unmatchedEntries.push(entry);
    }
    if (byEntryId[entry.id]!.passed) {
      passedCount += 1;
    } else {
      failedCount += 1;
    }
  }

  const unusedRecords = records.filter((rec) => !usedRecordIds.has(rec.id));

  return {
    result: {
      totalCount: entries.length,
      passedCount,
      failedCount,
      byEntryId,
      unusedRecords,
    },
    unmatchedEntries,
    unusedRecords,
  };
}

/**
 * Merges validated Pass 2 AI matches into a Pass 1 result.
 * Only upgrades entries that are currently `"missing"` and match unused records.
 * Amounts may differ by up to {@link PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW}.
 * Supports forward split (2+ costs ↔ 1 evidence) and reverse split (1 cost ↔ 2+ evidence);
 * both require the same `appliedPeriod`.
 */
export function mergeProfitCostEvidenceAiMatches(
  pass1: ProfitCostEvidencePass1Output,
  aiMatches: readonly ProfitEvidenceAiMatch[],
): ProfitCostEvidenceAnalysisResult {
  if (aiMatches.length === 0) {
    return pass1.result;
  }

  const unmatchedById = new Map<string, ProfitCostEntry>(
    pass1.unmatchedEntries.map((entry) => [entry.id, entry]),
  );
  const unusedById = new Map<string, HometaxEvidenceRecord>(
    pass1.unusedRecords.map((rec) => [rec.id, rec]),
  );

  const recordsByEntryId = new Map<string, HometaxEvidenceRecord[]>();
  const seenPairKeys = new Set<string>();

  for (const match of aiMatches) {
    if (
      typeof match.entryId !== "string" ||
      typeof match.recordId !== "string"
    ) {
      continue;
    }
    const pairKey = `${match.entryId}::${match.recordId}`;
    if (seenPairKeys.has(pairKey)) {
      continue;
    }
    const entry = unmatchedById.get(match.entryId);
    const record = unusedById.get(match.recordId);
    if (!entry || !record) {
      continue;
    }
    seenPairKeys.add(pairKey);
    const list = recordsByEntryId.get(entry.id);
    if (list) {
      if (!list.some((rec) => rec.id === record.id)) {
        list.push(record);
      }
    } else {
      recordsByEntryId.set(entry.id, [record]);
    }
  }

  const nextByEntryId: Record<string, ProfitCostEvidenceAnalysisItem> = {
    ...pass1.result.byEntryId,
  };
  const usedByAi = new Set<string>();
  const matchedEntryIds = new Set<string>();

  // Reverse split first: one cost ↔ 2+ evidence
  for (const [entryId, recordGroup] of recordsByEntryId.entries()) {
    if (recordGroup.length < 2) {
      continue;
    }
    const entry = unmatchedById.get(entryId);
    if (!entry) {
      continue;
    }
    if (recordGroup.some((rec) => usedByAi.has(rec.id))) {
      continue;
    }
    const samePeriod = recordGroup.every(
      (rec) => rec.appliedPeriod === entry.appliedPeriod,
    );
    if (!samePeriod) {
      continue;
    }
    const sum = recordGroup.reduce((acc, rec) => acc + rec.amount, 0);
    if (
      !amountsWithinTolerance(
        sum,
        entry.amount,
        PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
      )
    ) {
      continue;
    }
    nextByEntryId[entry.id] = buildAnalysisItem(
      entry.id,
      resolveStatusForMatchedRecords(entry, recordGroup),
      { splitMatched: true, matchedRecords: recordGroup },
    );
    matchedEntryIds.add(entry.id);
    for (const rec of recordGroup) {
      usedByAi.add(rec.id);
    }
  }

  // Forward split / 1:1 from remaining pairs (group by record)
  const entriesByRecordId = new Map<string, ProfitCostEntry[]>();
  for (const [entryId, recordGroup] of recordsByEntryId.entries()) {
    if (matchedEntryIds.has(entryId) || recordGroup.length !== 1) {
      continue;
    }
    const entry = unmatchedById.get(entryId);
    const record = recordGroup[0];
    if (!entry || !record || usedByAi.has(record.id)) {
      continue;
    }
    const list = entriesByRecordId.get(record.id);
    if (list) {
      list.push(entry);
    } else {
      entriesByRecordId.set(record.id, [entry]);
    }
  }

  for (const [recordId, group] of entriesByRecordId.entries()) {
    const record = unusedById.get(recordId);
    if (!record || usedByAi.has(recordId)) {
      continue;
    }
    if (group.some((entry) => matchedEntryIds.has(entry.id))) {
      continue;
    }
    if (group.length === 1) {
      const entry = group[0]!;
      if (
        !amountsWithinTolerance(
          entry.amount,
          record.amount,
          PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
        )
      ) {
        continue;
      }
      nextByEntryId[entry.id] = buildAnalysisItem(
        entry.id,
        resolveStatusForMatchedRecord(entry, record.kind),
        { matchedRecords: [record] },
      );
      matchedEntryIds.add(entry.id);
      usedByAi.add(recordId);
    } else if (group.length >= 2) {
      const samePeriod = group.every(
        (entry) => entry.appliedPeriod === record.appliedPeriod,
      );
      if (!samePeriod) {
        continue;
      }
      const sum = group.reduce((acc, item) => acc + item.amount, 0);
      if (
        !amountsWithinTolerance(
          sum,
          record.amount,
          PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW,
        )
      ) {
        continue;
      }
      for (const entry of group) {
        nextByEntryId[entry.id] = buildAnalysisItem(
          entry.id,
          resolveStatusForMatchedRecord(entry, record.kind),
          { splitMatched: true, matchedRecords: [record] },
        );
        matchedEntryIds.add(entry.id);
      }
      usedByAi.add(recordId);
    }
  }

  let passedCount = 0;
  let failedCount = 0;
  for (const item of Object.values(nextByEntryId)) {
    if (item.passed) {
      passedCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return {
    totalCount: pass1.result.totalCount,
    passedCount,
    failedCount,
    byEntryId: nextByEntryId,
    unusedRecords: pass1.unusedRecords.filter((rec) => !usedByAi.has(rec.id)),
  };
}

export function analyzeProfitCostEvidence(
  entries: readonly ProfitCostEntry[],
  records: readonly HometaxEvidenceRecord[],
): ProfitCostEvidenceAnalysisResult {
  return analyzeProfitCostEvidencePass1(entries, records).result;
}

function monthIndexFromYYYYMM(period: string): number | null {
  const m = period.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return year * 12 + (month - 1);
}

/**
 * Narrows unused Hometax records before sending to Pass 2 AI assist:
 * - Restricts to `targetPeriod` ± 1 month when `targetPeriod` (`YYYY-MM`) is given.
 * - Keeps records within ±{@link PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW} of an
 *   unmatched entry amount, or up to the unmatched total (+ tolerance) for
 *   possible multi-entry (split) matches.
 */
export function filterHometaxRecordsForAiAssist(
  unusedRecords: readonly HometaxEvidenceRecord[],
  unmatchedEntries: readonly ProfitCostEntry[],
  targetPeriod?: string,
): HometaxEvidenceRecord[] {
  if (unusedRecords.length === 0 || unmatchedEntries.length === 0) {
    return [];
  }
  const targetIdx = targetPeriod ? monthIndexFromYYYYMM(targetPeriod) : null;
  const totalUnmatchedAmount = unmatchedEntries.reduce(
    (acc, e) => acc + e.amount,
    0,
  );
  const tolerance = PROFIT_EVIDENCE_AMOUNT_TOLERANCE_KRW;

  return unusedRecords.filter((rec) => {
    if (targetIdx !== null) {
      const recIdx = monthIndexFromYYYYMM(rec.appliedPeriod);
      if (recIdx === null || Math.abs(recIdx - targetIdx) > 1) {
        return false;
      }
    }
    if (
      unmatchedEntries.some((entry) =>
        amountsWithinTolerance(entry.amount, rec.amount, tolerance),
      )
    ) {
      return true;
    }
    return (
      unmatchedEntries.length >= 2 &&
      rec.amount <= totalUnmatchedAmount + tolerance
    );
  });
}
