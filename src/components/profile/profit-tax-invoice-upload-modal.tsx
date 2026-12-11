"use client";

import { useEffect, useRef, useState } from "react";
import {
  PROFIT_TAX_INVOICE_ANALYZE_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_REUPLOAD_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_CANCEL_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_MODAL_TITLE,
  PROFIT_TAX_INVOICE_UPLOAD_NOTES,
  PROFIT_TAX_INVOICE_UPLOAD_SLOTS,
  type ProfitCostEntry,
  type ProfitTaxInvoiceUploadSlotKey,
} from "@/domain/profit-management";
import {
  analyzeProfitCostEvidencePass1,
  filterHometaxRecordsForAiAssist,
  formatProfitEvidenceAiProgressLabel,
  formatProfitEvidencePrimaryProgressLabel,
  mergeProfitCostEvidenceAiMatches,
  parseHometaxEvidenceRows,
  validateHometaxEvidenceRows,
  type ProfitCostEvidenceAnalysisResult,
  type ProfitEvidenceAiMatch,
} from "@/domain/profit-tax-invoice";

type ProfitTaxInvoiceUploadModalProps = {
  open: boolean;
  entries: readonly ProfitCostEntry[];
  targetPeriod?: string;
  onClose: () => void;
  onAnalysisComplete: (result: ProfitCostEvidenceAnalysisResult) => void;
};

type SlotStatus = "idle" | "missing" | "invalid";

const EXCEL_ACCEPT =
  ".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024;

async function readFirstSheetRows(file: File): Promise<unknown[][] | null> {
  if (file.size <= 0 || file.size > MAX_UPLOAD_FILE_BYTES) {
    return null;
  }
  try {
    const buffer = await file.arrayBuffer();
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return null;
    }
    const sheet = workbook.Sheets[firstSheetName];
    if (!sheet) {
      return null;
    }
    return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
  } catch {
    return null;
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

export function ProfitTaxInvoiceUploadModal({
  open,
  entries,
  targetPeriod,
  onClose,
  onAnalysisComplete,
}: ProfitTaxInvoiceUploadModalProps) {
  const [files, setFiles] = useState<
    Record<ProfitTaxInvoiceUploadSlotKey, File | null>
  >({
    taxInvoice: null,
    invoice: null,
    cashReceipt: null,
  });
  const [slotStatus, setSlotStatus] = useState<
    Record<ProfitTaxInvoiceUploadSlotKey, SlotStatus>
  >({
    taxInvoice: "idle",
    invoice: "idle",
    cashReceipt: "idle",
  });
  const [analysisPhase, setAnalysisPhase] = useState<"idle" | "primary" | "ai">(
    "idle",
  );
  const [progress, setProgress] = useState(0);
  const analyzing = analysisPhase !== "idle";

  const rowsBySlotRef = useRef<
    Record<ProfitTaxInvoiceUploadSlotKey, unknown[][] | null>
  >({
    taxInvoice: null,
    invoice: null,
    cashReceipt: null,
  });
  const inputRefs = useRef<
    Record<ProfitTaxInvoiceUploadSlotKey, HTMLInputElement | null>
  >({
    taxInvoice: null,
    invoice: null,
    cashReceipt: null,
  });
  const mountedRef = useRef(true);
  const aiProgressIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (aiProgressIntervalRef.current !== null) {
        window.clearInterval(aiProgressIntervalRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !analyzing) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, analyzing, onClose]);

  if (!open) {
    return null;
  }

  async function handleFileChange(
    key: ProfitTaxInvoiceUploadSlotKey,
    file: File | null,
  ) {
    if (!file) {
      return;
    }
    const rows = await readFirstSheetRows(file);
    const valid = rows !== null && validateHometaxEvidenceRows(rows, key);
    if (!valid) {
      rowsBySlotRef.current[key] = null;
      setFiles((prev) => ({ ...prev, [key]: null }));
      setSlotStatus((prev) => ({ ...prev, [key]: "invalid" }));
      return;
    }
    rowsBySlotRef.current[key] = rows;
    setFiles((prev) => ({ ...prev, [key]: file }));
    setSlotStatus((prev) => ({ ...prev, [key]: "idle" }));
  }

  async function handleAnalyze() {
    if (analyzing) {
      return;
    }
    const nextStatus: Record<ProfitTaxInvoiceUploadSlotKey, SlotStatus> = {
      taxInvoice: files.taxInvoice ? "idle" : "missing",
      invoice: files.invoice ? "idle" : "missing",
      cashReceipt: files.cashReceipt ? "idle" : "missing",
    };
    if (
      nextStatus.taxInvoice === "missing" ||
      nextStatus.invoice === "missing" ||
      nextStatus.cashReceipt === "missing"
    ) {
      setSlotStatus(nextStatus);
      return;
    }

    setAnalysisPhase("primary");
    setProgress(0);
    await nextFrame();

    const taxRows =
      rowsBySlotRef.current.taxInvoice ??
      (await readFirstSheetRows(files.taxInvoice!)) ??
      [];
    const taxRecords = parseHometaxEvidenceRows(taxRows, "taxInvoice");
    if (!mountedRef.current) return;
    setProgress(25);
    await nextFrame();

    const invoiceRows =
      rowsBySlotRef.current.invoice ??
      (await readFirstSheetRows(files.invoice!)) ??
      [];
    const invoiceRecords = parseHometaxEvidenceRows(invoiceRows, "invoice");
    if (!mountedRef.current) return;
    setProgress(50);
    await nextFrame();

    const cashRows =
      rowsBySlotRef.current.cashReceipt ??
      (await readFirstSheetRows(files.cashReceipt!)) ??
      [];
    const cashRecords = parseHometaxEvidenceRows(cashRows, "cashReceipt");
    if (!mountedRef.current) return;
    setProgress(75);
    await nextFrame();

    const allRecords = [...taxRecords, ...invoiceRecords, ...cashRecords];
    const pass1 = analyzeProfitCostEvidencePass1(entries, allRecords);
    if (!mountedRef.current) return;
    setProgress(100);
    await nextFrame();

    let finalResult = pass1.result;
    const aiCandidateRecords = filterHometaxRecordsForAiAssist(
      pass1.unusedRecords,
      pass1.unmatchedEntries,
      targetPeriod,
    );

    if (
      pass1.unmatchedEntries.length > 0 &&
      aiCandidateRecords.length > 0
    ) {
      setAnalysisPhase("ai");
      setProgress(10);
      await nextFrame();

      aiProgressIntervalRef.current = window.setInterval(() => {
        setProgress((prev) => (prev < 88 ? prev + 6 : prev));
      }, 400);

      try {
        const res = await fetch("/api/owner/profit-costs/analyze-evidence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entries: pass1.unmatchedEntries.map((entry) => ({
              entryId: entry.id,
              name: entry.name,
              amount: entry.amount,
              taxType: entry.taxType,
              paymentMethod: entry.paymentMethod,
              appliedPeriod: entry.appliedPeriod,
              businessRegistrationNumber: entry.businessRegistrationNumber,
            })),
            records: aiCandidateRecords.map((rec) => ({
              recordId: rec.id,
              kind: rec.kind,
              appliedPeriod: rec.appliedPeriod,
              amount: rec.amount,
              vendorName: rec.vendorName,
              businessRegistrationNumber: rec.businessRegistrationNumber,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            matches?: ProfitEvidenceAiMatch[];
          };
          if (Array.isArray(data.matches) && data.matches.length > 0) {
            finalResult = mergeProfitCostEvidenceAiMatches(pass1, data.matches);
          }
        }
      } catch {
        // Keep Pass 1 result intact on network/AI errors
      } finally {
        if (aiProgressIntervalRef.current !== null) {
          window.clearInterval(aiProgressIntervalRef.current);
          aiProgressIntervalRef.current = null;
        }
      }

      if (!mountedRef.current) return;
      setProgress(100);
      await nextFrame();
    }

    setAnalysisPhase("idle");
    onAnalysisComplete(finalResult);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-label={PROFIT_TAX_INVOICE_UPLOAD_MODAL_TITLE}
      onClick={(event) => {
        if (event.target === event.currentTarget && !analyzing) {
          onClose();
        }
      }}
    >
      <div className="flex w-full max-w-[380px] flex-col gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg">
        <p className="text-sm font-medium text-rsvd-text">
          {PROFIT_TAX_INVOICE_UPLOAD_MODAL_TITLE}
        </p>

        <div className="flex flex-col gap-2">
          {PROFIT_TAX_INVOICE_UPLOAD_SLOTS.map((slot) => {
            const file = files[slot.key];
            const status = slotStatus[slot.key];
            const isError = status === "missing" || status === "invalid";
            const placeholder =
              status === "invalid"
                ? slot.errorPlaceholder
                : status === "missing"
                  ? slot.requiredPlaceholder
                  : slot.placeholder;
            return (
              <div key={slot.key} className="flex items-center gap-2">
                <input
                  type="text"
                  disabled
                  readOnly
                  value={file ? file.name : ""}
                  placeholder={placeholder}
                  aria-label={slot.placeholder}
                  className={`box-border h-10 min-w-0 flex-1 truncate rounded-xl border border-rsvd-border bg-rsvd-bg px-3 text-sm text-rsvd-text disabled:opacity-100 ${
                    isError
                      ? "placeholder:text-rsvd-danger"
                      : "placeholder:text-rsvd-text-muted"
                  }`}
                />
                <input
                  ref={(node) => {
                    inputRefs.current[slot.key] = node;
                  }}
                  type="file"
                  accept={EXCEL_ACCEPT}
                  disabled={analyzing}
                  onChange={(event) => {
                    const picked = event.target.files?.[0] ?? null;
                    void handleFileChange(slot.key, picked);
                    event.target.value = "";
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => {
                    inputRefs.current[slot.key]?.click();
                  }}
                  className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                >
                  {file
                    ? PROFIT_TAX_INVOICE_REUPLOAD_BUTTON_LABEL
                    : PROFIT_TAX_INVOICE_UPLOAD_BUTTON_LABEL}
                </button>
              </div>
            );
          })}
        </div>

        <div className="space-y-1 text-xs leading-relaxed text-rsvd-text-muted">
          {PROFIT_TAX_INVOICE_UPLOAD_NOTES.map((line) => (
            <p key={line}>· {line}</p>
          ))}
        </div>

        <hr
          className="m-0 w-full border-0 border-t border-rsvd-border"
          aria-hidden="true"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={analyzing}
            onClick={onClose}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {PROFIT_TAX_INVOICE_UPLOAD_CANCEL_LABEL}
          </button>
          <button
            type="button"
            disabled={analyzing}
            onClick={() => {
              void handleAnalyze();
            }}
            aria-busy={analyzing}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {analysisPhase === "primary" ? (
              <span className="tabular-nums">
                {formatProfitEvidencePrimaryProgressLabel(progress)}
              </span>
            ) : analysisPhase === "ai" ? (
              <span className="tabular-nums">
                {formatProfitEvidenceAiProgressLabel(progress)}
              </span>
            ) : (
              <span>{PROFIT_TAX_INVOICE_ANALYZE_BUTTON_LABEL}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
