"use client";

import {
  formatOwnerDayReservationsTitle,
  type OwnerStoreDayReservation,
} from "@/domain/profile-calendar";
import { brandLogos } from "@/lib/brand-assets";

type OwnerDayReservationsModalProps = {
  dateKey: string;
  reservations: OwnerStoreDayReservation[];
  onOpenMessenger: (reservation: OwnerStoreDayReservation) => void;
  onClose: () => void;
};

/** 사장님 캘린더: 선택한 날짜의 예약 현황 (시간 · 닉네임 · 인원 · 메신저). */
export function OwnerDayReservationsModal({
  dateKey,
  reservations,
  onOpenMessenger,
  onClose,
}: OwnerDayReservationsModalProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-day-reservations-title"
    >
      <div className="flex max-h-[min(32rem,90dvh)] w-full max-w-sm flex-col rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        <h2
          id="owner-day-reservations-title"
          className="text-base font-medium text-rsvd-text"
        >
          {formatOwnerDayReservationsTitle(dateKey)}
        </h2>

        <ul className="mt-3 min-h-0 flex-1 divide-y divide-rsvd-border overflow-y-auto">
          {reservations.map((reservation) => (
            <li
              key={`${reservation.spaceId}:${reservation.guestEmail}:${reservation.time}`}
              className="flex items-center gap-3 py-2"
            >
              <span className="w-12 shrink-0 text-sm font-medium tabular-nums text-rsvd-text">
                {reservation.time}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-rsvd-text">
                {reservation.guestNickname}
              </span>
              <span className="shrink-0 text-sm tabular-nums text-rsvd-text-muted">
                {reservation.partySize != null
                  ? `${reservation.partySize}명`
                  : "-"}
              </span>
              <button
                type="button"
                aria-label={`${reservation.guestNickname} 메신저`}
                onClick={() => onOpenMessenger(reservation)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-rsvd-tint"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brandLogos.symbol}
                  alt=""
                  width={800}
                  height={800}
                  className="h-[1.75rem] w-[1.75rem]"
                />
              </button>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
        >
          확인
        </button>
      </div>
    </div>
  );
}
