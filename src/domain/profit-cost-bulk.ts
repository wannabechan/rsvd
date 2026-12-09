/**
 * Bulk cost upload (`+++...`) copy, limits, parsing, validation, and dedup.
 * Keep free of React/Next/DOM.
 */

import {
  formatProfitCostStamp,
  isKnownProfitCostAccount,
  isKnownProfitCostTaxType,
  normalizeProfitCostBusinessRegistrationNumber,
  normalizeProfitCostNameForStorage,
  parseProfitCostAmount,
  profitCostNameSimilarity,
  type ProfitCostEntry,
  type ProfitCostTaxType,
} from "@/domain/profit-management";

export const PROFIT_COST_BULK_TITLE =
  "한 번에 많은 비용들을 등록하는 기능입니다.";

export const PROFIT_COST_BULK_NOTICE_1 =
  "이미 단건 등록된 비용은 제외하세요.";

export const PROFIT_COST_BULK_NOTICE_3_BEFORE = "아래 ";
export const PROFIT_COST_BULK_NOTICE_3_HIGHLIGHT = "샘플파일 다운로드";
export const PROFIT_COST_BULK_NOTICE_3_AFTER = "를 통해 목록을 작성하세요.";

export const PROFIT_COST_BULK_NOTICE_STORE_BEFORE = "선택하신 ";
export const PROFIT_COST_BULK_NOTICE_STORE_AFTER = "에 대한 비용만 등록하세요.";

export const PROFIT_COST_BULK_NOTICE_4 =
  "작성된 목록파일을 업로드 하시면 등록이 진행됩니다.";

export const PROFIT_COST_BULK_CANCEL_LABEL = "취소";
export const PROFIT_COST_BULK_RESET_LABEL = "초기화";
export const PROFIT_COST_BULK_ANALYZE_LABEL = "목록분석";
export const PROFIT_COST_BULK_SAMPLE_DOWNLOAD_LABEL = "*샘플파일 다운로드";
export const PROFIT_COST_BULK_COMMIT_LABEL = "비용 등록 진행";
export const PROFIT_COST_BULK_CLOSE_LABEL = "닫기";

export const PROFIT_COST_BULK_FILE_ERROR_MESSAGE = "파일에 오류가 있습니다.";
export const PROFIT_COST_BULK_LIMIT_EXCEEDED_MESSAGE =
  "파일 한도를 초과합니다.";
export const PROFIT_COST_BULK_EMPTY_MESSAGE = "등록할 항목이 없습니다.";
export const PROFIT_COST_BULK_COMMIT_ERROR_MESSAGE = "등록 과정에 오류 발생";

export const PROFIT_COST_BULK_MAX_ROWS = 2000;
export const PROFIT_COST_BULK_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const PROFIT_COST_BULK_DUPLICATE_NAME_SIMILARITY_MIN = 0.9;

export const PROFIT_COST_BULK_EXCEL_HEADERS = [
  "비용명칭",
  "총결제금",
  "과세여부",
  "비용의종류",
  "적용연월",
  "결제완료여부",
  "결제일",
  "사업자등록번호",
] as const;

export const PROFIT_COST_BULK_EXCEL_DESCRIPTIONS = [
  "필수 · 일반텍스트",
  "필수 · 숫자",
  "필수 · 과세/비과세",
  "필수 · 목록 선택",
  "필수 · YYYY-MM",
  "필수 · 결제완료/미결제",
  "결제완료 시 필수 · 생략가능",
  "생략가능 · 숫자만",
] as const;

export const PROFIT_COST_BULK_TABLE_HEADERS = [
  "매장명칭",
  "비용명칭",
  "총결제금",
  "과세여부",
  "비용의종류",
  "적용연월",
  "결제완료여부",
  "결제일시",
  "사업자등록번호",
] as const;

export const PROFIT_COST_BULK_PAYMENT_STATUS_OPTIONS = [
  "결제완료",
  "미결제",
] as const;

export function formatProfitCostBulkAnalyzingMessage(percent: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return `데이터 분석 중 (${clamped}%)`;
}

export function formatProfitCostBulkErrorCountMessage(count: number): string {
  return `${count}개 목록에 오류가 있습니다.`;
}

export type ProfitCostBulkParsedRow = {
  name: string;
  amount: number;
  taxType: ProfitCostTaxType;
  account: string;
  appliedPeriod: string;
  paymentCompleted: boolean;
  stampedAt: string;
  businessRegistrationNumber: string;
};

function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) {
    return null;
  }
  // Excel epoch: 1899-12-30 UTC
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcDateAsStamp(date: Date): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = pad2(date.getUTCMonth() + 1);
  const dd = pad2(date.getUTCDate());
  const hh = pad2(date.getUTCHours());
  const min = pad2(date.getUTCMinutes());
  return `${yy}${mm}${dd} ${hh}:${min}`;
}

export function parseBulkAppliedPeriod(raw: unknown): string | null {
  if (raw == null) {
    return null;
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getUTCFullYear()}-${pad2(raw.getUTCMonth() + 1)}`;
  }
  if (typeof raw === "number") {
    const asInt = Math.trunc(raw);
    if (asInt >= 190001 && asInt <= 299912) {
      const s = String(asInt);
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(4, 6));
      if (m >= 1 && m <= 12) {
        return `${y}-${pad2(m)}`;
      }
    }
    const d = excelSerialToDate(raw);
    if (d) {
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
    }
    return null;
  }
  const text = String(raw).trim();
  if (!text) {
    return null;
  }
  const ymFull = /^(\d{4})[-/.년\s]+(\d{1,2})(?:월)?(?:[-/.일\s]+\d{1,2}일?)?$/.exec(
    text,
  );
  if (ymFull) {
    const y = Number(ymFull[1]);
    const m = Number(ymFull[2]);
    if (y >= 1900 && y <= 2999 && m >= 1 && m <= 12) {
      return `${y}-${pad2(m)}`;
    }
    return null;
  }
  const ymCompact = /^(\d{4})(\d{2})$/.exec(text);
  if (ymCompact) {
    const y = Number(ymCompact[1]);
    const m = Number(ymCompact[2]);
    if (y >= 1900 && y <= 2999 && m >= 1 && m <= 12) {
      return `${y}-${pad2(m)}`;
    }
    return null;
  }
  const yyMm = /^(\d{2})[-/.](\d{1,2})$/.exec(text);
  if (yyMm) {
    const y = 2000 + Number(yyMm[1]);
    const m = Number(yyMm[2]);
    if (m >= 1 && m <= 12) {
      return `${y}-${pad2(m)}`;
    }
  }
  return null;
}

export function parseBulkPaymentStamp(raw: unknown): string | null {
  if (raw == null) {
    return null;
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatUtcDateAsStamp(raw);
  }
  if (typeof raw === "number") {
    const asInt = Math.trunc(raw);
    if (asInt >= 19000101 && asInt <= 29991231) {
      const s = String(asInt);
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(4, 6));
      const d = Number(s.slice(6, 8));
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${String(y).slice(-2)}${pad2(m)}${pad2(d)} 00:00`;
      }
    }
    const d = excelSerialToDate(raw);
    if (d) {
      return formatUtcDateAsStamp(d);
    }
    return null;
  }
  const text = String(raw).trim();
  if (!text) {
    return null;
  }
  // yymmdd hh:mm
  const already = /^(\d{2})(\d{2})(\d{2})\s+(\d{1,2}):(\d{2})$/.exec(text);
  if (already) {
    const m = Number(already[2]);
    const d = Number(already[3]);
    const h = Number(already[4]);
    const min = Number(already[5]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && h <= 23 && min <= 59) {
      return `${already[1]}${pad2(m)}${pad2(d)} ${pad2(h)}:${pad2(min)}`;
    }
    return null;
  }
  // YYYY-MM-DD [HH:mm[:ss]] or YY/MM/DD [HH:mm]
  const ymd =
    /^(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(
      text,
    );
  if (ymd) {
    const yearNum =
      ymd[1].length === 2 ? 2000 + Number(ymd[1]) : Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    const h = ymd[4] ? Number(ymd[4]) : 0;
    const min = ymd[5] ? Number(ymd[5]) : 0;
    if (
      yearNum >= 1900 &&
      yearNum <= 2999 &&
      m >= 1 &&
      m <= 12 &&
      d >= 1 &&
      d <= 31 &&
      h <= 23 &&
      min <= 59
    ) {
      return `${String(yearNum).slice(-2)}${pad2(m)}${pad2(d)} ${pad2(h)}:${pad2(min)}`;
    }
    return null;
  }
  // YYYYMMDD or YYMMDD
  const compact = /^(\d{2,4})(\d{2})(\d{2})$/.exec(text);
  if (compact && (compact[1].length === 2 || compact[1].length === 4)) {
    const m = Number(compact[2]);
    const d = Number(compact[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${compact[1].slice(-2)}${pad2(m)}${pad2(d)} 00:00`;
    }
  }
  return null;
}

export function parseBulkPaymentCompleted(raw: unknown): boolean | null {
  if (raw == null) {
    return null;
  }
  const text = String(raw).trim();
  if (text === "결제완료") {
    return true;
  }
  if (text === "미결제") {
    return false;
  }
  return null;
}

export function isBulkHeaderRowValid(cells: readonly unknown[]): boolean {
  if (cells.length < PROFIT_COST_BULK_EXCEL_HEADERS.length) {
    return false;
  }
  for (let i = 0; i < PROFIT_COST_BULK_EXCEL_HEADERS.length; i += 1) {
    const actual = String(cells[i] ?? "").replace(/\s+/g, "");
    const expected = PROFIT_COST_BULK_EXCEL_HEADERS[i];
    if (actual !== expected) {
      return false;
    }
  }
  return true;
}

export function isBulkRowEmpty(cells: readonly unknown[]): boolean {
  for (let i = 0; i < PROFIT_COST_BULK_EXCEL_HEADERS.length; i += 1) {
    const v = cells[i];
    if (v != null && String(v).trim() !== "") {
      return false;
    }
  }
  return true;
}

export function parseAndValidateBulkCostRow(
  cells: readonly unknown[],
  now = new Date(),
): { ok: true; row: ProfitCostBulkParsedRow } | { ok: false } {
  const nameRaw = cells[0] == null ? "" : String(cells[0]);
  const name = normalizeProfitCostNameForStorage(nameRaw);
  const amount = parseProfitCostAmount(
    typeof cells[1] === "number"
      ? cells[1]
      : cells[1] == null
        ? ""
        : String(cells[1]),
  );
  const taxTypeRaw = cells[2] == null ? "" : String(cells[2]).trim();
  const account = cells[3] == null ? "" : String(cells[3]).trim();
  const appliedPeriod = parseBulkAppliedPeriod(cells[4]);
  const paymentCompleted = parseBulkPaymentCompleted(cells[5]);
  const rawPaymentDate = cells[6];
  const hasPaymentDate =
    rawPaymentDate != null && String(rawPaymentDate).trim() !== "";
  const parsedStamp = hasPaymentDate
    ? parseBulkPaymentStamp(rawPaymentDate)
    : null;
  const bizRegRaw = cells[7] == null ? "" : String(cells[7]);
  const businessRegistrationNumber =
    normalizeProfitCostBusinessRegistrationNumber(bizRegRaw);

  if (
    !name ||
    amount == null ||
    !isKnownProfitCostTaxType(taxTypeRaw) ||
    !isKnownProfitCostAccount(account) ||
    !appliedPeriod ||
    paymentCompleted == null
  ) {
    return { ok: false };
  }

  if (paymentCompleted && !parsedStamp) {
    return { ok: false };
  }
  if (hasPaymentDate && !parsedStamp) {
    return { ok: false };
  }

  const stampedAt = parsedStamp ?? formatProfitCostStamp(now);

  return {
    ok: true,
    row: {
      name,
      amount,
      taxType: taxTypeRaw,
      account,
      appliedPeriod,
      paymentCompleted,
      stampedAt,
      businessRegistrationNumber,
    },
  };
}

/**
 * Duplicate against existing store rows:
 * name similarity >= 0.9 + amount + taxType + appliedPeriod + paymentCompleted + payment date (yymmdd).
 */
export function isBulkRowDuplicateOfExisting(
  candidate: ProfitCostBulkParsedRow,
  existingEntries: readonly ProfitCostEntry[],
): boolean {
  const candKey = normalizeProfitCostNameForStorage(candidate.name);
  const candDate = candidate.stampedAt.slice(0, 6);
  for (const existing of existingEntries) {
    if (
      existing.amount !== candidate.amount ||
      existing.taxType !== candidate.taxType ||
      existing.appliedPeriod !== candidate.appliedPeriod ||
      existing.paymentCompleted !== candidate.paymentCompleted
    ) {
      continue;
    }
    if (existing.stampedAt.slice(0, 6) !== candDate) {
      continue;
    }
    const existKey = normalizeProfitCostNameForStorage(existing.name);
    if (
      profitCostNameSimilarity(candKey, existKey) >=
      PROFIT_COST_BULK_DUPLICATE_NAME_SIMILARITY_MIN
    ) {
      return true;
    }
  }
  return false;
}
