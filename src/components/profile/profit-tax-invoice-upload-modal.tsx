"use client";

import { useEffect, useRef, useState } from "react";
import {
  PROFIT_TAX_INVOICE_ANALYZE_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_REQUIRED_PLACEHOLDER,
  PROFIT_TAX_INVOICE_REUPLOAD_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_BUTTON_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_CANCEL_LABEL,
  PROFIT_TAX_INVOICE_UPLOAD_MODAL_TITLE,
  PROFIT_TAX_INVOICE_UPLOAD_NOTES,
  PROFIT_TAX_INVOICE_UPLOAD_SLOTS,
  type ProfitTaxInvoiceUploadSlotKey,
} from "@/domain/profit-management";

type ProfitTaxInvoiceUploadModalProps = {
  open: boolean;
  onClose: () => void;
};

const EXCEL_ACCEPT =
  ".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function ProfitTaxInvoiceUploadModal({
  open,
  onClose,
}: ProfitTaxInvoiceUploadModalProps) {
  const [files, setFiles] = useState<
    Record<ProfitTaxInvoiceUploadSlotKey, File | null>
  >({
    taxInvoice: null,
    invoice: null,
    cashReceipt: null,
  });
  const [missingSlots, setMissingSlots] = useState<
    Record<ProfitTaxInvoiceUploadSlotKey, boolean>
  >({
    taxInvoice: false,
    invoice: false,
    cashReceipt: false,
  });
  const [analyzing, setAnalyzing] = useState(false);

  const inputRefs = useRef<
    Record<ProfitTaxInvoiceUploadSlotKey, HTMLInputElement | null>
  >({
    taxInvoice: null,
    invoice: null,
    cashReceipt: null,
  });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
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

  function handleFileChange(key: ProfitTaxInvoiceUploadSlotKey, file: File | null) {
    if (!file) {
      return;
    }
    setFiles((prev) => ({ ...prev, [key]: file }));
    setMissingSlots((prev) => ({ ...prev, [key]: false }));
  }

  function handleAnalyze() {
    if (analyzing) {
      return;
    }
    const nextMissing: Record<ProfitTaxInvoiceUploadSlotKey, boolean> = {
      taxInvoice: !files.taxInvoice,
      invoice: !files.invoice,
      cashReceipt: !files.cashReceipt,
    };
    if (
      nextMissing.taxInvoice ||
      nextMissing.invoice ||
      nextMissing.cashReceipt
    ) {
      setMissingSlots(nextMissing);
      return;
    }

    setAnalyzing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setAnalyzing(false);
      onClose();
    }, 2000);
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
            const isMissing = missingSlots[slot.key];
            return (
              <div key={slot.key} className="flex items-center gap-2">
                <input
                  type="text"
                  disabled
                  readOnly
                  value={file ? file.name : ""}
                  placeholder={
                    isMissing
                      ? PROFIT_TAX_INVOICE_REQUIRED_PLACEHOLDER
                      : slot.placeholder
                  }
                  aria-label={slot.placeholder}
                  className={`box-border h-10 min-w-0 flex-1 truncate rounded-xl border border-rsvd-border bg-rsvd-bg px-3 text-sm text-rsvd-text disabled:opacity-100 ${
                    isMissing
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
                    handleFileChange(slot.key, picked);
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
            onClick={handleAnalyze}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {analyzing ? (
              <span
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                aria-hidden="true"
              />
            ) : null}
            <span>{PROFIT_TAX_INVOICE_ANALYZE_BUTTON_LABEL}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
