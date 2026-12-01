"use client";

import {
  formatReservationSummaryLines,
  RESERVATION_CONFIRMED_CANCELLED_TITLE_SUFFIX,
  RESERVATION_CONFIRMED_SUMMARY_FOOTER_LABEL,
  RESERVATION_CONFIRMED_SUMMARY_TITLE,
  RESERVATION_REQUEST_BUTTON_LABEL,
  RESERVATION_REQUEST_DONE_BUTTON_LABEL,
  RESERVATION_SUMMARY_TITLE,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";

type ReservationSummaryCardProps = {
  fields: ReservationSummaryFields;
  onRequest?: () => void;
  requested?: boolean;
  /**
   * Invert card colors while the booking is actively pending/confirmed.
   * Cleared after cancel-done so both variants return to default surface.
   */
  emphasized?: boolean;
  /** Owner-approved confirmation variant. */
  variant?: "request" | "confirmed";
  /** Cancel/reject-done archived booking — title suffix + struck footer. */
  cancelled?: boolean;
};

export function ReservationSummaryCard({
  fields,
  onRequest,
  requested = false,
  emphasized = false,
  variant = "request",
  cancelled = false,
}: ReservationSummaryCardProps) {
  const lines = formatReservationSummaryLines(fields);
  const isConfirmed = variant === "confirmed";
  // Invert only while parent marks the card active (pending request / live confirm).
  // After cancel-done, both variants return to default surface colors.
  const invert = emphasized;
  const title = isConfirmed
    ? cancelled
      ? `${RESERVATION_CONFIRMED_SUMMARY_TITLE} ${RESERVATION_CONFIRMED_CANCELLED_TITLE_SUFFIX}`
      : RESERVATION_CONFIRMED_SUMMARY_TITLE
    : RESERVATION_SUMMARY_TITLE;
  const footerLabel = isConfirmed
    ? RESERVATION_CONFIRMED_SUMMARY_FOOTER_LABEL
    : requested
      ? RESERVATION_REQUEST_DONE_BUTTON_LABEL
      : RESERVATION_REQUEST_BUTTON_LABEL;
  const footerDisabled = isConfirmed || requested;

  return (
    <div
      className={`w-full rounded-2xl border p-3 ${
        invert
          ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand"
          : "border-rsvd-border bg-rsvd-surface text-rsvd-text"
      }`}
      aria-label={
        isConfirmed
          ? cancelled
            ? "취소된 확정 예약 정보"
            : "확정 예약 정보"
          : "예약 요약"
      }
    >
      <div className="text-sm leading-relaxed">
        <p>{title}</p>
        <p className="mt-0" aria-hidden="true">
          &nbsp;
        </p>
        <div className="space-y-1">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
      <hr
        className={`my-3 border-0 border-t ${
          invert ? "border-rsvd-on-brand/35" : "border-rsvd-border"
        }`}
      />
      <button
        type="button"
        disabled={footerDisabled}
        onClick={isConfirmed ? undefined : onRequest}
        className={`inline-flex h-11 w-full items-center justify-center rounded-full text-sm font-medium transition ${
          invert
            ? "bg-rsvd-surface text-rsvd-brand hover:bg-rsvd-tint disabled:bg-rsvd-surface/80 disabled:text-rsvd-disabled-text"
            : "bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        }`}
      >
        <span className={cancelled && isConfirmed ? "line-through" : undefined}>
          {footerLabel}
        </span>
      </button>
    </div>
  );
}
