"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeEmail } from "@/domain/auth";
import {
  GUEST_MEMO_DELETED_TEXT,
  GUEST_MEMO_EDITED_TAG,
  GUEST_MEMO_EMPTY_TEXT,
  GUEST_MEMO_INPUT_PLACEHOLDER,
  formatGuestMemoCatchtableCancelledText,
  guestMemoAuthorDisplayName,
  guestMemoLoyaltyTitleSuffix,
  guestMemoModalTitle,
  type GuestMemoEntry,
} from "@/domain/guest-memo";

type GuestMemoModalProps = {
  open: boolean;
  spaceId: string;
  guestEmail: string;
  guestNickname: string;
  currentUserEmail: string;
  onClose: () => void;
};

type ComposerMode =
  | { kind: "create" }
  | { kind: "edit"; memoId: string; memoSpaceId: string }
  | { kind: "delete"; memoId: string; memoSpaceId: string };

function formatMemoTime(iso: string, spaceName?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const timePart = `${m}/${d} ${hh}:${mm}`;
  const store = spaceName?.trim();
  return store ? `${timePart} at ${store}` : timePart;
}

function MemoPlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function MemoPencilIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function MemoTrashIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

export function GuestMemoModal({
  open,
  spaceId,
  guestEmail,
  guestNickname,
  currentUserEmail,
  onClose,
}: GuestMemoModalProps) {
  const [memos, setMemos] = useState<GuestMemoEntry[]>([]);
  const [loyaltyIndexDisplay, setLoyaltyIndexDisplay] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<ComposerMode>({ kind: "create" });
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const normalizedMe = normalizeEmail(currentUserEmail);
  const titleBase = guestMemoModalTitle(guestNickname);
  const loyaltyTitleSuffix = loyaltyIndexDisplay
    ? guestMemoLoyaltyTitleSuffix(loyaltyIndexDisplay)
    : "";
  const headerTitle = loyaltyTitleSuffix
    ? `${titleBase} ${loyaltyTitleSuffix}`
    : titleBase;

  useEffect(() => {
    if (!open || !spaceId || !guestEmail) {
      return;
    }
    let cancelled = false;
    async function load() {
      setMode({ kind: "create" });
      setDraft("");
      setLoyaltyIndexDisplay(null);
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/guest-memos?spaceId=${encodeURIComponent(spaceId)}&guestEmail=${encodeURIComponent(guestEmail)}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        const data = (await res.json()) as {
          ok?: boolean;
          memos?: GuestMemoEntry[];
          loyaltyIndexDisplay?: string;
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!res.ok || !data.ok || !Array.isArray(data.memos)) {
          setError(data.error ?? "메모를 불러오지 못했습니다.");
          setMemos([]);
          setLoyaltyIndexDisplay(null);
        } else {
          setMemos(data.memos);
          const loyalty =
            typeof data.loyaltyIndexDisplay === "string"
              ? data.loyaltyIndexDisplay.trim()
              : "";
          setLoyaltyIndexDisplay(loyalty || null);
        }
      } catch {
        if (!cancelled) {
          setError("네트워크 오류가 발생했습니다.");
          setLoyaltyIndexDisplay(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, spaceId, guestEmail]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [open, memos.length]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  function resetComposer() {
    setMode({ kind: "create" });
    setDraft("");
    setError(null);
  }

  function startEdit(memo: GuestMemoEntry) {
    setMode({
      kind: "edit",
      memoId: memo.id,
      memoSpaceId: memo.spaceId || spaceId,
    });
    setDraft(memo.text);
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  function startDelete(memo: GuestMemoEntry) {
    setMode({
      kind: "delete",
      memoId: memo.id,
      memoSpaceId: memo.spaceId || spaceId,
    });
    setDraft(memo.text);
    setError(null);
  }

  async function handleSubmit() {
    if (busy) {
      return;
    }
    setError(null);

    if (mode.kind === "delete") {
      setBusy(true);
      try {
        const res = await fetch("/api/guest-memos", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            spaceId,
            memoSpaceId: mode.memoSpaceId,
            guestEmail,
            memoId: mode.memoId,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          memos?: GuestMemoEntry[];
          error?: string;
        };
        if (!res.ok || !data.ok || !Array.isArray(data.memos)) {
          setError(data.error ?? "메모를 삭제하지 못했습니다.");
        } else {
          setMemos(data.memos);
          resetComposer();
        }
      } catch {
        setError("네트워크 오류가 발생했습니다.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) {
      return;
    }

    setBusy(true);
    try {
      const isEdit = mode.kind === "edit";
      const res = await fetch("/api/guest-memos", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          isEdit
            ? {
                spaceId,
                memoSpaceId: mode.memoSpaceId,
                guestEmail,
                memoId: mode.memoId,
                text: trimmed,
              }
            : { spaceId, guestEmail, text: trimmed },
        ),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        memos?: GuestMemoEntry[];
        error?: string;
      };
      if (!res.ok || !data.ok || !Array.isArray(data.memos)) {
        setError(data.error ?? "메모를 저장하지 못했습니다.");
      } else {
        setMemos(data.memos);
        resetComposer();
      }
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const isDeleteMode = mode.kind === "delete";
  const isEditMode = mode.kind === "edit";
  const canSubmit = isDeleteMode ? !busy : Boolean(draft.trim()) && !busy;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-3"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex h-[90dvh] w-full max-w-[456px] flex-col overflow-hidden rounded-2xl border border-rsvd-border bg-rsvd-bg shadow-2xl">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-rsvd-border bg-rsvd-surface px-4">
          <h2 className="flex min-w-0 flex-1 items-baseline overflow-hidden text-sm font-medium text-rsvd-text">
            <span className="min-w-0 truncate">{titleBase}</span>
            {loyaltyTitleSuffix ? (
              <span className="shrink-0 font-normal text-rsvd-text-muted">
                {`\u00A0${loyaltyTitleSuffix}`}
              </span>
            ) : null}
          </h2>
          <button
            type="button"
            aria-label="메모장 닫기"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rsvd-text-muted transition hover:bg-rsvd-bg hover:text-rsvd-text"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div
          ref={listRef}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
        >
          {loading ? (
            <p className="py-8 text-center text-xs text-rsvd-text-muted">
              불러오는 중…
            </p>
          ) : memos.length === 0 ? (
            <p className="py-8 text-center text-xs text-rsvd-text-muted">
              {GUEST_MEMO_EMPTY_TEXT}
            </p>
          ) : (
            memos.map((memo) => {
              const isMine = normalizeEmail(memo.authorEmail) === normalizedMe;
              const isDeleted = Boolean(memo.deletedAt);
              const isActiveTarget =
                (isEditMode || isDeleteMode) && mode.memoId === memo.id;

              return (
                <div
                  key={memo.id}
                  className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`mb-1 flex items-center gap-1.5 px-1 text-[0.75rem] text-rsvd-text-muted ${
                      isMine ? "justify-end" : "justify-start"
                    }`}
                  >
                    <span className="font-medium text-rsvd-text">
                      {guestMemoAuthorDisplayName(memo)}
                    </span>
                    {isMine && !isDeleted ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="메모 수정"
                          onClick={() => startEdit(memo)}
                          className="inline-flex h-5 w-5 items-center justify-center rounded text-rsvd-text-muted transition hover:bg-rsvd-surface hover:text-rsvd-text"
                        >
                          <MemoPencilIcon />
                        </button>
                        <button
                          type="button"
                          aria-label="메모 삭제"
                          onClick={() => startDelete(memo)}
                          className="inline-flex h-5 w-5 items-center justify-center rounded text-rsvd-text-muted transition hover:bg-rsvd-surface hover:text-rsvd-danger"
                        >
                          <MemoTrashIcon />
                        </button>
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isMine
                        ? "bg-rsvd-tint text-rsvd-text"
                        : "border border-rsvd-border bg-rsvd-surface text-rsvd-text"
                    } ${
                      isActiveTarget
                        ? isDeleteMode
                          ? "ring-1 ring-rsvd-danger"
                          : "ring-1 ring-rsvd-brand"
                        : ""
                    }`}
                  >
                    {isDeleted ? (
                      <span className="text-rsvd-text-muted">
                        {GUEST_MEMO_DELETED_TEXT}
                      </span>
                    ) : (
                      <>
                        <span>{memo.text}</span>
                        {memo.editedAt ? (
                          <span className="ml-1.5 text-[0.6875rem] text-rsvd-text-muted">
                            {GUEST_MEMO_EDITED_TAG}
                          </span>
                        ) : null}
                        {memo.catchtableCancelledOn ? (
                          <div className="mt-2 border-t border-rsvd-border pt-2 text-rsvd-text-muted">
                            {formatGuestMemoCatchtableCancelledText(
                              memo.catchtableCancelledOn,
                            )}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[0.6875rem] text-rsvd-text-muted">
                    {formatMemoTime(memo.createdAt, memo.spaceName)}
                  </span>
                </div>
              );
            })
          )}
        </div>

        <footer className="shrink-0 border-t border-rsvd-border bg-rsvd-surface px-3 py-2.5">
          {error ? (
            <p className="mb-1.5 text-xs text-rsvd-danger" role="alert">
              {error}
            </p>
          ) : null}
          {isEditMode || isDeleteMode ? (
            <div className="mb-[9px] flex items-center gap-2 text-xs">
              <span
                className={
                  isDeleteMode ? "text-rsvd-danger" : "text-rsvd-brand"
                }
              >
                {isDeleteMode ? "삭제할 메모 확인" : "메모 수정 중"}
              </span>
              <span aria-hidden="true" className="text-rsvd-border">
                |
              </span>
              <button
                type="button"
                onClick={resetComposer}
                className="text-rsvd-text-muted hover:text-rsvd-text"
              >
                취소하기
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <label className="sr-only" htmlFor="guest-memo-input">
              손님 메모 입력
            </label>
            <textarea
              ref={inputRef}
              id="guest-memo-input"
              rows={1}
              value={draft}
              disabled={isDeleteMode}
              onChange={(event) => {
                if (!isDeleteMode) {
                  setDraft(event.target.value);
                }
              }}
              placeholder={GUEST_MEMO_INPUT_PLACEHOLDER}
              className="reservation-chat-input max-h-28 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-rsvd-border bg-rsvd-surface px-3 py-2 text-sm text-rsvd-text placeholder:text-rsvd-text-muted focus:border-rsvd-brand focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-rsvd-bg disabled:text-rsvd-text-muted"
            />
            <button
              type="button"
              disabled={!canSubmit}
              aria-label={
                isDeleteMode
                  ? "메모 삭제 확인"
                  : isEditMode
                    ? "메모 수정 완료"
                    : "메모 등록"
              }
              onClick={() => {
                void handleSubmit();
              }}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-rsvd-on-brand transition disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text ${
                isDeleteMode
                  ? "bg-rsvd-danger hover:opacity-90"
                  : "bg-rsvd-brand hover:bg-rsvd-brand-strong"
              }`}
            >
              {isDeleteMode ? (
                <MemoTrashIcon className="h-5 w-5" />
              ) : (
                <MemoPlusIcon />
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
