"use client";

import {
  formatReservationSummaryLines,
  RESERVATION_REQUEST_BUTTON_LABEL,
  RESERVATION_REQUEST_DONE_BUTTON_LABEL,
  RESERVATION_SUMMARY_TITLE,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";

type ReservationSummaryCardProps = {
  fields: ReservationSummaryFields;
  onRequest: () => void;
  requested?: boolean;
  /** Pending request — invert card colors for emphasis. */
  emphasized?: boolean;
};

export function ReservationSummaryCard({
  fields,
  onRequest,
  requested = false,
  emphasized = false,
}: ReservationSummaryCardProps) {
  const lines = formatReservationSummaryLines(fields);

  return (
    <div
      className={`w-full rounded-2xl border p-3 ${
        emphasized
          ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand"
          : "border-rsvd-border bg-rsvd-surface text-rsvd-text"
      }`}
      aria-label="예약 요약"
    >
      <div className="text-sm leading-relaxed">
        <p>{RESERVATION_SUMMARY_TITLE}</p>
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
          emphasized ? "border-rsvd-on-brand/35" : "border-rsvd-border"
        }`}
      />
      <button
        type="button"
        disabled={requested}
        onClick={onRequest}
        className={`inline-flex h-11 w-full items-center justify-center rounded-full text-sm font-medium transition ${
          emphasized
            ? "bg-rsvd-surface text-rsvd-brand hover:bg-rsvd-tint disabled:bg-rsvd-surface/80 disabled:text-rsvd-disabled-text"
            : "bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        }`}
      >
        {requested
          ? RESERVATION_REQUEST_DONE_BUTTON_LABEL
          : RESERVATION_REQUEST_BUTTON_LABEL}
      </button>
    </div>
  );
}
