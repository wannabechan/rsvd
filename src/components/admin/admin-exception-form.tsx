"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  exceptionDateRangeError,
  type AdminSpace,
  type ExceptionDateRange,
  type ExceptionKind,
} from "@/domain/admin-space";
import { routes } from "@/lib/routes";

type AdminExceptionFormProps = {
  space: AdminSpace;
  exception?: ExceptionDateRange;
  /** admin | owner — changes API + back navigation. */
  variant?: "admin" | "owner";
};

const DATE_PLACEHOLDER = "날짜를 선택하세요.";

function ExceptionDateField({
  label,
  value,
  onChange,
  min,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  min?: string;
  disabled?: boolean;
}) {
  const empty = !value.trim();
  return (
    <label className="block text-sm">
      <span className="font-medium text-rsvd-text">{label}</span>
      <span className="relative mt-2 block">
        {empty ? (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-sm ${
              disabled ? "text-rsvd-disabled-text" : "text-rsvd-text-muted"
            }`}
          >
            {DATE_PLACEHOLDER}
          </span>
        ) : null}
        {disabled ? (
          // Plain text field — Whale still paints a chevron on disabled type=date.
          <input
            type="text"
            value=""
            disabled
            readOnly
            tabIndex={-1}
            aria-disabled="true"
            aria-label={DATE_PLACEHOLDER}
            className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3 py-2.5 text-sm text-transparent"
          />
        ) : (
          <span className="auth-combo">
            <input
              type="date"
              value={value}
              min={min || undefined}
              onChange={(event) => onChange(event.target.value)}
              aria-label={empty ? DATE_PLACEHOLDER : undefined}
              className={`auth-input w-full rounded-xl border border-rsvd-border px-3 py-2.5 text-sm ${
                empty
                  ? "bg-rsvd-surface text-transparent"
                  : "bg-rsvd-surface text-rsvd-text"
              }`}
            />
          </span>
        )}
      </span>
    </label>
  );
}

export function AdminExceptionForm({
  space,
  exception,
  variant = "admin",
}: AdminExceptionFormProps) {
  const router = useRouter();
  const isEdit = Boolean(exception);
  const isOwner = variant === "owner";
  const listHref = isOwner
    ? routes.ownerExceptions
    : routes.adminSpaceExceptions(space.id);
  // Add flow always opens blank dates; edit keeps the saved range.
  const [startDate, setStartDate] = useState(
    isEdit ? (exception?.startDate ?? "") : "",
  );
  const [endDate, setEndDate] = useState(isEdit ? (exception?.endDate ?? "") : "");
  // New entries start with no kind selected; edit keeps the saved value.
  const [kind, setKind] = useState<ExceptionKind | null>(
    isEdit ? (exception?.kind ?? null) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    const validationError = exceptionDateRangeError({ startDate, endDate, kind });
    if (validationError || !kind) {
      setError(validationError ?? "예외 유형을 선택해 주세요.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const url = isOwner
        ? isEdit
          ? `/api/owner/space/exceptions/${exception!.id}?spaceId=${encodeURIComponent(space.id)}`
          : `/api/owner/space/exceptions?spaceId=${encodeURIComponent(space.id)}`
        : isEdit
          ? `/api/admin/spaces/${space.id}/exceptions/${exception!.id}`
          : `/api/admin/spaces/${space.id}/exceptions`;
      const response = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ startDate, endDate, kind }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "저장에 실패했습니다.");
        setSaving(false);
        return;
      }
      router.push(listHref);
      router.refresh();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSaving(false);
    }
  }

  return (
    <div className={isOwner ? "w-full" : "max-w-xl"}>
      {isOwner ? null : (
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-lg font-medium text-rsvd-text">
            {isEdit ? "예외 날짜 수정" : "예외 날짜 추가"}{" "}
            <span className="font-normal text-rsvd-text-muted">/ {space.name}</span>
          </h1>
          <Link
            href={listHref}
            className="text-sm text-rsvd-text-muted transition hover:text-rsvd-brand"
          >
            ← 예외 날짜
          </Link>
        </div>
      )}

      {error ? (
        <p className="mb-4 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div
        className={`grid grid-cols-1 gap-4 ${isOwner ? "" : "sm:grid-cols-2"}`}
      >
        <ExceptionDateField
          label="시작일"
          value={startDate}
          onChange={(next) => {
            setStartDate(next);
            // Drop end if it would fall before the new start (same day stays valid).
            if (endDate && next && endDate < next) {
              setEndDate("");
            }
          }}
        />
        <ExceptionDateField
          label="종료일"
          value={endDate}
          onChange={setEndDate}
          min={startDate || undefined}
          disabled={!startDate.trim()}
        />
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium text-rsvd-text">예외 유형</legend>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 text-sm text-rsvd-text">
            <input
              type="radio"
              name="exception-kind"
              checked={kind === "closed"}
              onChange={() => setKind("closed")}
              className="accent-[var(--rsvd-brand)]"
            />
            예외휴무
          </label>
          <label className="flex items-center gap-2 text-sm text-rsvd-text">
            <input
              type="radio"
              name="exception-kind"
              checked={kind === "open"}
              onChange={() => setKind("open")}
              className="accent-[var(--rsvd-brand)]"
            />
            예외영업
          </label>
        </div>
      </fieldset>

      <div className="mt-8 flex gap-2">
        <Link
          href={listHref}
          className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-5 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
        >
          취소
        </Link>
        <button
          type="button"
          onClick={() => {
            void handleSave();
          }}
          disabled={saving}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-rsvd-brand px-5 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          {saving ? <ButtonSpinner /> : null}
          저장
        </button>
      </div>
    </div>
  );
}
