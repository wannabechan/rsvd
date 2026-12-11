/**
 * Pure Hometax evidence spreadsheet format detection & validation.
 * Keep free of React/Next/DOM.
 */

import type { ProfitTaxInvoiceUploadSlotKey } from "@/domain/profit-management";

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
