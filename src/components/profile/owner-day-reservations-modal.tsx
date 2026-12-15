"use client";

import {
  OWNER_DAY_MODAL_SPACE_NAME_PREFIX,
  formatOwnerDayReservationsTitle,
} from "@/domain/profile-calendar";
import { brandLogos } from "@/lib/brand-assets";

/** One row of a day-reservations modal (owner or guest calendar). */
export type DayReservationRow = {
  key: string;
  time: string;
  /** Store name (main line when nickname is absent, sub line otherwise). */
  spaceName: string;
  /** Main line when present (owner rows); null for guest rows. */
  nickname: string | null;
  partySize: number | null;
  /** Optional contact line (e.g. Club-native hold phone). */
  contactPhone?: string | null;
  /** When false, nickname is plain text (no memo affordance). */
  allowNicknameSelect?: boolean;
  /** Per-row override for messenger icon visibility (e.g. mixed supervisor/staff). */
  showMessenger?: boolean;
};

type OwnerDayReservationsModalProps = {
  dateKey: string;
  rows: DayReservationRow[];
  onOpenMessenger: (row: DayReservationRow) => void;
  onSelectNickname?: (row: DayReservationRow) => void;
  onClose: () => void;
  /** Staff store view: hide messenger; party size stays at the trailing edge. */
  showMessenger?: boolean;
};

/**
 * 캘린더 날짜 모달: 제목 M월 D일, 행 = 시간 · 라벨 · 인원 · 메신저, 하단 확인.
 * 사장님(전 매장 합산)과 예약자(내 예약) 모두 이 디자인을 씁니다.
 */
export function OwnerDayReservationsModal({
  dateKey,
  rows,
  onOpenMessenger,
  onSelectNickname,
  onClose,
  showMessenger = true,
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
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex items-center gap-3 py-2"
            >
              <span className="w-12 shrink-0 text-sm font-medium tabular-nums text-rsvd-text">
                {row.time}
              </span>
              <span className="min-w-0 flex-1">
                {row.nickname &&
                onSelectNickname &&
                row.allowNicknameSelect !== false ? (
                  <button
                    type="button"
                    onClick={() => onSelectNickname(row)}
                    className="inline-flex max-w-full items-baseline text-left text-sm text-rsvd-text transition hover:text-rsvd-brand"
                    aria-label={`${row.nickname} 님 메모 열기`}
                  >
                    <span className="truncate">{row.nickname}</span>
                    <sup
                      className="ml-0.5 shrink-0 text-[0.65em] leading-none"
                      aria-hidden="true"
                    >
                      *
                    </sup>
                  </button>
                ) : (
                  <span className="block truncate text-sm text-rsvd-text">
                    {row.nickname ?? row.spaceName}
                  </span>
                )}
                {row.nickname ? (
                  <span className="block truncate text-xs text-rsvd-text-muted">
                    {`${OWNER_DAY_MODAL_SPACE_NAME_PREFIX}${row.spaceName}`}
                  </span>
                ) : null}
                {row.contactPhone?.trim() ? (
                  <span className="block truncate text-xs text-rsvd-text-muted">
                    {row.contactPhone.trim()}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-sm tabular-nums text-rsvd-text-muted">
                {row.partySize != null ? `${row.partySize}명` : "-"}
              </span>
              {row.showMessenger ?? showMessenger ? (
                <button
                  type="button"
                  aria-label={`${row.spaceName} 메신저`}
                  onClick={() => onOpenMessenger(row)}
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
              ) : null}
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
