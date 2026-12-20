"use client";

import {
  OWNER_DAY_MODAL_CALL_ARIA_LABEL,
  OWNER_DAY_MODAL_CLUB_NAME_SUFFIX,
  OWNER_DAY_MODAL_SPACE_NAME_PREFIX,
  formatOwnerDayReservationsTitle,
} from "@/domain/profile-calendar";
import { ownerDayModalDividerKind } from "@/domain/owner-day-modal";
import { toTelHref } from "@/domain/space";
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
  /** Club-native hold phone — dial button only (not shown as text). */
  contactPhone?: string | null;
  /** Club-native hold: show ` | RSV Club` and optional call control. */
  fromClub?: boolean;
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
  /** Owner 예약 N팀 modal: darker lines between stores, lighter within a store. */
  spaceGroupDividers?: boolean;
};

function DayModalCallIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.81.36 1.6.7 2.35a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.75.34 1.54.57 2.35.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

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
  spaceGroupDividers = false,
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

        <ul
          className={`mt-3 min-h-0 flex-1 overflow-y-auto ${
            spaceGroupDividers ? "" : "divide-y divide-rsvd-border"
          }`}
        >
          {rows.map((row, index) => {
            const callHref = row.fromClub
              ? toTelHref(row.contactPhone ?? "")
              : "";
            const divider = spaceGroupDividers
              ? ownerDayModalDividerKind(
                  index === 0 ? null : (rows[index - 1]?.spaceName ?? null),
                  row.spaceName,
                )
              : null;
            const dividerClass =
              divider === "store"
                ? "border-t border-rsvd-text-muted"
                : divider === "within"
                  ? "border-t border-rsvd-border"
                  : "";
            return (
              <li
                key={row.key}
                className={`flex items-center gap-3 py-2 ${dividerClass}`}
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
                    <span className="flex min-w-0 items-center gap-1 text-sm text-rsvd-text">
                      <span className="min-w-0 truncate">
                        {row.nickname ?? row.spaceName}
                        {row.fromClub && row.nickname ? (
                          <span className="text-rsvd-text-muted">
                            {OWNER_DAY_MODAL_CLUB_NAME_SUFFIX}
                          </span>
                        ) : null}
                      </span>
                      {callHref ? (
                        <a
                          href={callHref}
                          aria-label={OWNER_DAY_MODAL_CALL_ARIA_LABEL}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-rsvd-text-muted transition hover:bg-rsvd-tint hover:text-rsvd-brand"
                        >
                          <DayModalCallIcon />
                        </a>
                      ) : null}
                    </span>
                  )}
                  {row.nickname ? (
                    <span className="block truncate text-xs text-rsvd-text-muted">
                      {`${OWNER_DAY_MODAL_SPACE_NAME_PREFIX}${row.spaceName}`}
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
            );
          })}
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
