"use client";

import { useRef, useState } from "react";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  formatProfitCostBulkAnalyzingMessage,
  formatProfitCostBulkErrorCountMessage,
  formatProfitCostBulkPreviewSummary,
  isBulkHeaderRowValid,
  isBulkRowDuplicateOfExisting,
  isBulkRowEmpty,
  isBulkSampleExampleRow,
  parseAndValidateBulkCostRow,
  PROFIT_COST_BULK_ANALYZE_LABEL,
  PROFIT_COST_BULK_CANCEL_LABEL,
  PROFIT_COST_BULK_CLOSE_LABEL,
  PROFIT_COST_BULK_COMMIT_ERROR_MESSAGE,
  PROFIT_COST_BULK_COMMIT_LABEL,
  PROFIT_COST_BULK_EMPTY_MESSAGE,
  PROFIT_COST_BULK_EXCEL_HEADERS,
  PROFIT_COST_BULK_FILE_ERROR_MESSAGE,
  PROFIT_COST_BULK_FILE_PLACEHOLDER,
  PROFIT_COST_BULK_LIMIT_EXCEEDED_MESSAGE,
  PROFIT_COST_BULK_MAX_FILE_BYTES,
  PROFIT_COST_BULK_MAX_ROWS,
  PROFIT_COST_BULK_NOTICE_1,
  PROFIT_COST_BULK_NOTICE_3,
  PROFIT_COST_BULK_NOTICE_4,
  PROFIT_COST_BULK_NOTICE_PAID_ONLY,
  PROFIT_COST_BULK_NOTICE_STORE_AFTER,
  PROFIT_COST_BULK_NOTICE_STORE_BEFORE,
  PROFIT_COST_BULK_RESET_LABEL,
  PROFIT_COST_BULK_SAMPLE_DOWNLOAD_LABEL,
  PROFIT_COST_BULK_TABLE_HEADERS,
  PROFIT_COST_BULK_TITLE,
  type ProfitCostBulkParsedRow,
} from "@/domain/profit-cost-bulk";
import {
  formatProfitCostAmountDisplay,
  formatProfitCostAppliedYyMm,
  formatProfitCostRegisteredDateTime,
  type ProfitCostEntry,
} from "@/domain/profit-management";

const CANCEL_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg";

const CONFIRM_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong";

type ModalState =
  | { kind: "closed" }
  | { kind: "analyzing"; percent: number }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: ProfitCostBulkParsedRow[] }
  | { kind: "committing"; rows: ProfitCostBulkParsedRow[] };

function extractCellValue(value: unknown): unknown {
  if (value == null) {
    return "";
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "object") {
    const obj = value as {
      result?: unknown;
      text?: unknown;
      richText?: Array<{ text?: string }>;
    };
    if (obj.result !== undefined) {
      return obj.result;
    }
    if (typeof obj.text === "string") {
      return obj.text;
    }
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part) => part.text ?? "").join("");
    }
  }
  return value;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export function ProfitCostBulkPanel(props: {
  spaceId: string;
  storeName: string;
  existingEntries: readonly ProfitCostEntry[];
  onClose: () => void;
  onCommitted: (entries: ProfitCostEntry[]) => void;
}) {
  const { spaceId, storeName, existingEntries, onClose, onCommitted } = props;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [modal, setModal] = useState<ModalState>({ kind: "closed" });

  function resetFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function analyzeFile() {
    if (!selectedFile) {
      return;
    }
    if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
      setModal({ kind: "error", message: PROFIT_COST_BULK_FILE_ERROR_MESSAGE });
      return;
    }
    if (selectedFile.size > PROFIT_COST_BULK_MAX_FILE_BYTES) {
      setModal({
        kind: "error",
        message: PROFIT_COST_BULK_LIMIT_EXCEEDED_MESSAGE,
      });
      return;
    }

    setModal({ kind: "analyzing", percent: 5 });
    await yieldToMain();

    try {
      const buffer = await selectedFile.arrayBuffer();
      setModal({ kind: "analyzing", percent: 20 });
      await yieldToMain();

      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        setModal({
          kind: "error",
          message: PROFIT_COST_BULK_FILE_ERROR_MESSAGE,
        });
        return;
      }

      const colCount = PROFIT_COST_BULK_EXCEL_HEADERS.length;
      const headerRow = sheet.getRow(1);
      const headerCells: unknown[] = [];
      for (let col = 1; col <= colCount; col += 1) {
        headerCells.push(extractCellValue(headerRow.getCell(col).value));
      }
      if (!isBulkHeaderRowValid(headerCells)) {
        setModal({
          kind: "error",
          message: PROFIT_COST_BULK_FILE_ERROR_MESSAGE,
        });
        return;
      }

      // Row 1 = headers, Row 2 = sample example row (skipped if untouched), Row 2+ = data rows.
      const totalRows = Math.max(0, sheet.rowCount - 1);
      const nonEmptyRows: unknown[][] = [];
      for (let r = 2; r <= sheet.rowCount; r += 1) {
        const row = sheet.getRow(r);
        const cells: unknown[] = [];
        for (let col = 1; col <= colCount; col += 1) {
          cells.push(extractCellValue(row.getCell(col).value));
        }
        if (isBulkRowEmpty(cells)) {
          continue;
        }
        if (r === 2 && isBulkSampleExampleRow(cells)) {
          continue;
        }
        nonEmptyRows.push(cells);
        if (nonEmptyRows.length > PROFIT_COST_BULK_MAX_ROWS) {
          setModal({
            kind: "error",
            message: PROFIT_COST_BULK_LIMIT_EXCEEDED_MESSAGE,
          });
          return;
        }
        if (totalRows > 0 && (r - 1) % 100 === 0) {
          const pct = 20 + Math.round(((r - 1) / totalRows) * 35);
          setModal({ kind: "analyzing", percent: pct });
          await yieldToMain();
        }
      }

      if (nonEmptyRows.length === 0) {
        setModal({ kind: "error", message: PROFIT_COST_BULK_EMPTY_MESSAGE });
        return;
      }

      const parsed: ProfitCostBulkParsedRow[] = [];
      let errorCount = 0;

      for (let i = 0; i < nonEmptyRows.length; i += 1) {
        const result = parseAndValidateBulkCostRow(nonEmptyRows[i]);
        if (!result.ok) {
          errorCount += 1;
        } else if (!isBulkRowDuplicateOfExisting(result.row, existingEntries)) {
          parsed.push(result.row);
        }
        if ((i + 1) % 50 === 0 || i + 1 === nonEmptyRows.length) {
          const pct = 55 + Math.round(((i + 1) / nonEmptyRows.length) * 45);
          setModal({ kind: "analyzing", percent: pct });
          await yieldToMain();
        }
      }

      if (errorCount > 0) {
        setModal({
          kind: "error",
          message: formatProfitCostBulkErrorCountMessage(errorCount),
        });
        return;
      }

      if (parsed.length === 0) {
        setModal({ kind: "error", message: PROFIT_COST_BULK_EMPTY_MESSAGE });
        return;
      }

      setModal({ kind: "ready", rows: parsed });
    } catch {
      setModal({ kind: "error", message: PROFIT_COST_BULK_FILE_ERROR_MESSAGE });
    }
  }

  async function commitBulkRows() {
    if (modal.kind !== "ready") {
      return;
    }
    const rowsToCommit = modal.rows;
    setModal({ kind: "committing", rows: rowsToCommit });
    try {
      const response = await fetch("/api/owner/profit-costs/bulk", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spaceId,
          rows: rowsToCommit,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        entries?: ProfitCostEntry[];
      };
      if (!response.ok || !data.ok || !Array.isArray(data.entries)) {
        setModal({
          kind: "error",
          message: PROFIT_COST_BULK_COMMIT_ERROR_MESSAGE,
        });
        return;
      }
      setModal({ kind: "closed" });
      resetFile();
      onCommitted(data.entries);
    } catch {
      setModal({
        kind: "error",
        message: PROFIT_COST_BULK_COMMIT_ERROR_MESSAGE,
      });
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <p className="text-left text-sm font-medium text-rsvd-text">
        {PROFIT_COST_BULK_TITLE}
      </p>

      <div className="rounded-xl border border-rsvd-border bg-rsvd-bg px-3.5 py-3 text-xs leading-relaxed text-rsvd-text-muted">
        <p>· {PROFIT_COST_BULK_NOTICE_1}</p>
        <p className="mt-1">
          · {PROFIT_COST_BULK_NOTICE_STORE_BEFORE}
          <span className="text-rsvd-text underline underline-offset-2">
            {storeName}
          </span>
          {PROFIT_COST_BULK_NOTICE_STORE_AFTER}
        </p>
        <p className="mt-1">· {PROFIT_COST_BULK_NOTICE_PAID_ONLY}</p>
        <p className="mt-1">· {PROFIT_COST_BULK_NOTICE_3}</p>
        <p className="mt-1">· {PROFIT_COST_BULK_NOTICE_4}</p>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-sm text-rsvd-text">
        <span
          className={`min-w-0 truncate ${
            selectedFile ? "text-rsvd-text" : "text-rsvd-text-muted"
          }`}
        >
          {selectedFile ? selectedFile.name : PROFIT_COST_BULK_FILE_PLACEHOLDER}
        </span>
        <span className="shrink-0 text-xs font-medium text-rsvd-brand">
          파일 선택
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            setSelectedFile(file);
          }}
        />
      </label>

      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={onClose}
          className={`${CANCEL_BTN_CLASS} col-span-1`}
        >
          {PROFIT_COST_BULK_CANCEL_LABEL}
        </button>
        <button
          type="button"
          onClick={resetFile}
          disabled={!selectedFile}
          className={`${CANCEL_BTN_CLASS} col-span-1 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
        >
          {PROFIT_COST_BULK_RESET_LABEL}
        </button>
        <button
          type="button"
          disabled={!selectedFile}
          onClick={() => {
            void analyzeFile();
          }}
          className={`${CONFIRM_BTN_CLASS} col-span-2 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
        >
          {PROFIT_COST_BULK_ANALYZE_LABEL}
        </button>
      </div>

      <div className="flex justify-end pt-[5px]">
        <a
          href="/api/owner/profit-costs/bulk-sample"
          download="rsvd_비용등록샘플.xlsx"
          className="px-0 text-left text-xs font-normal text-rsvd-text-muted"
        >
          {PROFIT_COST_BULK_SAMPLE_DOWNLOAD_LABEL}
        </a>
      </div>

      {modal.kind !== "closed" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="대량 비용 분석"
        >
          <div className="flex max-h-[82dvh] w-full max-w-[440px] flex-col rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            {modal.kind === "analyzing" ? (
              <div className="flex min-h-40 items-center justify-center">
                <p className="text-sm font-medium text-rsvd-text tabular-nums">
                  {formatProfitCostBulkAnalyzingMessage(modal.percent)}
                </p>
              </div>
            ) : modal.kind === "error" ? (
              <>
                <div className="flex min-h-36 items-center justify-center px-2">
                  <p className="text-center text-sm font-medium text-rsvd-danger">
                    {modal.message}
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setModal({ kind: "closed" });
                    }}
                    className={`${CANCEL_BTN_CLASS} w-full`}
                  >
                    {PROFIT_COST_BULK_CLOSE_LABEL}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-rsvd-border">
                  <table className="w-max min-w-full border-collapse text-left text-xs text-rsvd-text">
                    <thead className="sticky top-0 bg-rsvd-bg">
                      <tr>
                        {PROFIT_COST_BULK_TABLE_HEADERS.map((header) => (
                          <th
                            key={header}
                            className="whitespace-nowrap border-b border-rsvd-border px-2.5 py-2 font-medium text-rsvd-text-muted"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {modal.rows.map((row, idx) => (
                        <tr
                          key={`${row.name}-${row.stampedAt}-${idx}`}
                          className="border-b border-rsvd-border last:border-b-0"
                        >
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {storeName}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {row.name}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 tabular-nums">
                            ₩{formatProfitCostAmountDisplay(row.amount)}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {row.taxType}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {row.account}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 tabular-nums">
                            {formatProfitCostAppliedYyMm(row.appliedPeriod)}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 tabular-nums">
                            {row.paymentCompleted
                              ? formatProfitCostRegisteredDateTime(row.stampedAt)
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {row.paymentMethod}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p
                  className="mt-3 text-center text-sm font-medium tabular-nums text-rsvd-text"
                  aria-live="polite"
                >
                  {formatProfitCostBulkPreviewSummary(modal.rows)}
                </p>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={modal.kind === "committing"}
                    onClick={() => {
                      setModal({ kind: "closed" });
                    }}
                    className={`${CANCEL_BTN_CLASS} col-span-1 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {PROFIT_COST_BULK_CLOSE_LABEL}
                  </button>
                  <button
                    type="button"
                    disabled={modal.kind === "committing"}
                    onClick={() => {
                      void commitBulkRows();
                    }}
                    className={`${CONFIRM_BTN_CLASS} col-span-2 disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text`}
                  >
                    {modal.kind === "committing" ? (
                      <ButtonSpinner tone="on-brand" />
                    ) : (
                      PROFIT_COST_BULK_COMMIT_LABEL
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
