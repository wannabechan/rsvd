"use client";

import {
  formatReservationSummaryLines,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";

type ReservationSummaryCardProps = {
  fields: ReservationSummaryFields;
  onRequest: () => void;
  requested?: boolean;
};

export function ReservationSummaryCard({
  fields,
  onRequest,
  requested = false,
}: ReservationSummaryCardProps) {
  const lines = formatReservationSummaryLines(fields);

  return (
    <div
      className="w-full rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
      aria-label="예약 요약"
    >
      <div className="space-y-1 text-sm leading-relaxed text-rsvd-text">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <hr className="my-3 border-0 border-t border-rsvd-border" />
      <button
        type="button"
        disabled={requested}
        onClick={onRequest}
        className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
      >
        예약 요청하기
      </button>
    </div>
  );
}
