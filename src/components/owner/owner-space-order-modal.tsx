"use client";

import { useEffect, useState } from "react";
import {
  OWNER_SPACE_ORDER_CANCEL_LABEL,
  OWNER_SPACE_ORDER_INCOMPLETE_NAME,
  OWNER_SPACE_ORDER_MODAL_TITLE,
  OWNER_SPACE_ORDER_MOVE_DOWN_LABEL,
  OWNER_SPACE_ORDER_MOVE_UP_LABEL,
  OWNER_SPACE_ORDER_SAVE_ERROR,
  OWNER_SPACE_ORDER_SAVE_LABEL,
  moveOwnerSpaceOrderItem,
} from "@/domain/owner-space-order";

export type OwnerSpaceOrderItem = {
  id: string;
  name: string;
  complete: boolean;
};

type OwnerSpaceOrderModalProps = {
  open: boolean;
  spaces: readonly OwnerSpaceOrderItem[];
  onClose: () => void;
  onSaved: (orderedIds: string[]) => void;
};

export function OwnerSpaceOrderModal({
  open,
  spaces,
  onClose,
  onSaved,
}: OwnerSpaceOrderModalProps) {
  const [draft, setDraft] = useState<OwnerSpaceOrderItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setDraft([...spaces]);
    setSaving(false);
    setError(null);
  }, [open, spaces]);

  useEffect(() => {
    if (!open || saving) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, saving, onClose]);

  if (!open) {
    return null;
  }

  async function handleSave() {
    if (saving || draft.length < 2) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/spaces/order", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spaceIds: draft.map((row) => row.id) }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        spaceIds?: string[];
        error?: string;
      };
      if (!response.ok || !data.ok || !Array.isArray(data.spaceIds)) {
        setError(data.error ?? OWNER_SPACE_ORDER_SAVE_ERROR);
        setSaving(false);
        return;
      }
      onSaved(data.spaceIds);
      onClose();
    } catch {
      setError(OWNER_SPACE_ORDER_SAVE_ERROR);
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-label={OWNER_SPACE_ORDER_MODAL_TITLE}
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="flex w-full max-w-[380px] flex-col gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg">
        <p className="text-sm font-medium text-rsvd-text">
          {OWNER_SPACE_ORDER_MODAL_TITLE}
        </p>

        <ul className="flex max-h-[22rem] flex-col gap-2 overflow-y-auto" aria-label="매장 순서">
          {draft.map((row, index) => {
            const label = row.complete
              ? row.name.trim() || OWNER_SPACE_ORDER_INCOMPLETE_NAME
              : OWNER_SPACE_ORDER_INCOMPLETE_NAME;
            return (
              <li
                key={row.id}
                className="flex min-w-0 items-center gap-2 rounded-xl border border-rsvd-border bg-rsvd-bg px-3 py-2.5"
              >
                <span className="w-5 shrink-0 text-xs tabular-nums text-rsvd-text-muted">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-rsvd-text">
                  {label}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={saving || index === 0}
                    aria-label={`${label} ${OWNER_SPACE_ORDER_MOVE_UP_LABEL}`}
                    onClick={() => {
                      setDraft((prev) =>
                        moveOwnerSpaceOrderItem(prev, index, index - 1),
                      );
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rsvd-border bg-rsvd-surface text-rsvd-text transition hover:bg-rsvd-tint disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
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
                      <path d="M4 9.5 8 5.5 12 9.5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    disabled={saving || index === draft.length - 1}
                    aria-label={`${label} ${OWNER_SPACE_ORDER_MOVE_DOWN_LABEL}`}
                    onClick={() => {
                      setDraft((prev) =>
                        moveOwnerSpaceOrderItem(prev, index, index + 1),
                      );
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rsvd-border bg-rsvd-surface text-rsvd-text transition hover:bg-rsvd-tint disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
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
                      <path d="M4 6.5 8 10.5 12 6.5" />
                    </svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {error ? (
          <p className="text-xs text-rsvd-danger" role="alert">
            {error}
          </p>
        ) : null}

        <hr
          className="m-0 w-full border-0 border-t border-rsvd-border"
          aria-hidden="true"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {OWNER_SPACE_ORDER_CANCEL_LABEL}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {OWNER_SPACE_ORDER_SAVE_LABEL}
          </button>
        </div>
      </div>
    </div>
  );
}
