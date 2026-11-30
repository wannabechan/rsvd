"use client";

import { normalizePhone } from "@/domain/auth";

type ReservationContactFormProps = {
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  confirmed?: boolean;
  canConfirm: boolean;
};

export function ReservationContactForm({
  value,
  onChange,
  onConfirm,
  confirmed = false,
  canConfirm,
}: ReservationContactFormProps) {
  return (
    <div
      className="w-full rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
      aria-label="긴급 연락처 입력"
    >
      <label className="sr-only" htmlFor="reservation-contact-input">
        긴급 연락처
      </label>
      <input
        id="reservation-contact-input"
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        placeholder="연락처를 입력하세요."
        value={value}
        disabled={confirmed}
        onChange={(event) => onChange(normalizePhone(event.target.value))}
        className="auth-input w-full rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted disabled:bg-rsvd-bg disabled:text-rsvd-text-muted"
      />
      <button
        type="button"
        disabled={!canConfirm || confirmed}
        onClick={onConfirm}
        className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
      >
        확인
      </button>
    </div>
  );
}
