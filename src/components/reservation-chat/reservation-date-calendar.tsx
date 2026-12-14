"use client";

import { useEffect, useMemo, useState } from "react";
import {
  reservationHopeTimeHeading,
  reservationPartySizeHeading,
} from "@/domain/reservation-chat";
import {
  bookingWindowRange,
  dayAvailability,
  isBookableStartTimeTooSoon,
  listAllowedPartySizes,
  listBookableTimeGroups,
  startOfLocalDay,
  toDateKey,
  type DayAvailability,
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

type ReservationDateCalendarProps = {
  spaceName: string;
  booking: SpaceBookingRules;
  /** Reserved counts keyed by `${date}T${HH:mm}`. Defaults to empty. */
  occupancy?: ReservationOccupancyMap;
  /** External closes (RSV Club) keyed by `${date}T${HH:mm}`. */
  closures?: ReservationSlotClosureMap;
  selectedDate: string | null;
  selectedTime: string | null;
  selectedPartySize: number | null;
  onSelectDate: (dateKey: string | null) => void;
  onSelectTime: (time: string) => void;
  onSelectPartySize: (partySize: number) => void;
  onConfirmTime: () => void;
  onConfirmParty: () => void;
  /** After time confirm, freeze date/time and show party picker. */
  timeConfirmed?: boolean;
  /** After party confirm, freeze party picker. */
  partyConfirmed?: boolean;
};

export function ReservationDateCalendar({
  spaceName,
  booking,
  occupancy = {},
  closures = {},
  selectedDate,
  selectedTime,
  selectedPartySize,
  onSelectDate,
  onSelectTime,
  onSelectPartySize,
  onConfirmTime,
  onConfirmParty,
  timeConfirmed = false,
  partyConfirmed = false,
}: ReservationDateCalendarProps) {
  const today = useMemo(() => startOfLocalDay(new Date()), []);
  // Tick so the 1-hour lead strikethrough reflects the current minute.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  // Default month = today+buffer (even if that day is closed/sold out).
  const bookingWindow = useMemo(() => {
    const range = bookingWindowRange(booking, today);
    if (range.end < range.start) {
      return { start: range.start, end: range.start };
    }
    return range;
  }, [booking, today]);
  const defaultMonth = useMemo(
    () =>
      new Date(
        bookingWindow.start.getFullYear(),
        bookingWindow.start.getMonth(),
        1,
      ),
    [bookingWindow.start],
  );
  // Past: only one month before default. Future: unlimited (not capped by bookable range).
  const minMonth = useMemo(
    () =>
      new Date(defaultMonth.getFullYear(), defaultMonth.getMonth() - 1, 1),
    [defaultMonth],
  );
  const [viewMonth, setViewMonth] = useState(() => defaultMonth);

  useEffect(() => {
    setViewMonth((current) => {
      if (isMonthBefore(current, minMonth)) {
        return minMonth;
      }
      return current;
    });
  }, [minMonth]);

  const days = useMemo(() => buildCalendarDays(viewMonth), [viewMonth]);
  const monthLabel = formatMonthLabel(viewMonth);
  const canGoPrev = isMonthBefore(minMonth, viewMonth);

  const timeGroups = useMemo(() => {
    if (!selectedDate) {
      return [];
    }
    if (
      dayAvailability(booking, selectedDate, today, occupancy, closures) !==
      "available"
    ) {
      return [];
    }
    return listBookableTimeGroups(booking, selectedDate, occupancy, closures);
  }, [booking, closures, occupancy, selectedDate, today]);

  // Drop a selection that became sold out while the picker is still open.
  useEffect(() => {
    if (!selectedDate || timeConfirmed) {
      return;
    }
    if (
      dayAvailability(booking, selectedDate, today, occupancy, closures) !==
      "available"
    ) {
      onSelectDate(null);
      return;
    }
    if (!selectedTime) {
      return;
    }
    const stillOpen = timeGroups.some((group) =>
      group.times.some(
        (option) =>
          option.time === selectedTime &&
          !option.soldOut &&
          !isBookableStartTimeTooSoon(selectedDate, option.time, now),
      ),
    );
    if (!stillOpen) {
      onSelectTime("");
    }
    // Parent handlers are recreated each render — gate on selection + occupancy only.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [
    booking,
    closures,
    occupancy,
    selectedDate,
    selectedTime,
    timeConfirmed,
    timeGroups,
    today,
    now,
  ]);

  const partySizes = useMemo(
    () => listAllowedPartySizes(booking),
    [booking],
  );

  return (
    <div
      className="w-full max-w-[20rem] rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
      aria-label="예약 희망일 선택"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        {canGoPrev ? (
          <button
            type="button"
            aria-label="이전 달"
            onClick={() => {
              setViewMonth(
                (current) =>
                  new Date(current.getFullYear(), current.getMonth() - 1, 1),
              );
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-rsvd-brand transition hover:bg-rsvd-tint"
          >
            <MonthNavTriangle direction="left" />
          </button>
        ) : (
          <span className="inline-flex h-8 w-8" aria-hidden="true" />
        )}
        <p className="text-sm font-medium text-rsvd-text">{monthLabel}</p>
        <button
          type="button"
          aria-label="다음 달"
          onClick={() => {
            setViewMonth(
              (current) =>
                new Date(current.getFullYear(), current.getMonth() + 1, 1),
            );
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-rsvd-brand transition hover:bg-rsvd-tint"
        >
          <MonthNavTriangle direction="right" />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((day) => (
          <span
            key={day}
            className="py-1 text-center text-[0.7rem] font-medium text-rsvd-text-muted"
          >
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 overflow-visible">
        {days.map((day, index) => {
          if (!day) {
            return <span key={`empty-${index}`} className="h-9" />;
          }

          const dateKey = toDateKey(day);
          const availability = dayAvailability(
            booking,
            dateKey,
            today,
            occupancy,
            closures,
          );
          const isSelected = selectedDate === dateKey;
          const isToday = toDateKey(today) === dateKey;
          const selectable = availability === "available";

          return (
            <button
              key={dateKey}
              type="button"
              aria-label={ariaLabelForDay(day, availability)}
              aria-pressed={isSelected}
              onClick={() => {
                if (timeConfirmed) {
                  return;
                }
                // Non-bookable days clear the time table instead of selecting.
                if (!selectable) {
                  onSelectDate(null);
                  return;
                }
                onSelectDate(dateKey);
              }}
              className={`relative inline-flex h-9 items-center justify-center overflow-visible rounded-full text-sm transition ${
                isToday ? "font-bold" : ""
              } ${
                isSelected
                  ? "border border-rsvd-brand bg-rsvd-tint text-rsvd-brand"
                  : availability === "unavailable"
                    ? "text-rsvd-disabled-bg hover:bg-rsvd-bg"
                    : availability === "soldOut"
                      ? "text-rsvd-text hover:bg-rsvd-bg"
                      : `border border-transparent text-rsvd-text hover:border-rsvd-border hover:bg-rsvd-surface ${
                          isToday ? "text-rsvd-brand" : ""
                        }`
              }`}
            >
              <span className="relative inline-flex items-center justify-center overflow-visible">
                {isToday ? (
                  <span className="text-[0.605rem] font-bold leading-none tracking-tight">
                    TODAY
                  </span>
                ) : (
                  day.getDate()
                )}
                {availability === "soldOut" ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center text-current"
                  >
                    {/* 110% of prior 0.9rem mark; 1px stroke; inherits date color. */}
                    <svg
                      viewBox="0 0 24 24"
                      className="h-[0.99rem] w-[0.99rem] overflow-visible"
                      fill="none"
                    >
                      <path
                        d="M3 3l18 18M21 3L3 21"
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDate && timeGroups.length > 0 ? (
        <div className="mt-[21px]">
          <div className="flex flex-col gap-1" aria-hidden="true">
            <hr className="m-0 border-0 border-t border-rsvd-border" />
            <hr className="m-0 border-0 border-t border-rsvd-border" />
          </div>
          <p className="mt-[22px] text-xs font-medium text-rsvd-text-muted">
            {reservationHopeTimeHeading(spaceName, selectedDate)}
          </p>
          <div className="mt-3 space-y-3">
            {timeGroups.map((group, groupIndex) => {
              const groupSoldOut = group.times.every((option) => option.soldOut);
              return (
                <div
                  key={group.slotId}
                  className={
                    groupIndex > 0 ? "border-t border-rsvd-border pt-3" : ""
                  }
                >
                  <div className="grid grid-cols-4 gap-1.5">
                    {group.times.map((option) => {
                      const isTimeSelected = selectedTime === option.time;
                      const tooSoon = isBookableStartTimeTooSoon(
                        selectedDate,
                        option.time,
                        now,
                      );
                      const struck = option.soldOut || groupSoldOut || tooSoon;
                      return (
                        <button
                          key={`${group.slotId}-${option.time}`}
                          type="button"
                          aria-pressed={isTimeSelected}
                          aria-label={
                            tooSoon && !option.soldOut
                              ? `${option.time} 선택 불가`
                              : struck
                                ? `${option.time} 예약 마감`
                                : `${option.time} 선택`
                          }
                          disabled={struck || timeConfirmed}
                          onClick={() => onSelectTime(option.time)}
                          className={`inline-flex h-9 items-center justify-center rounded-xl border text-sm transition ${
                            struck
                              ? "cursor-not-allowed border-rsvd-border bg-rsvd-surface text-rsvd-text-muted line-through"
                              : isTimeSelected
                                ? "border-rsvd-brand bg-rsvd-tint font-medium text-rsvd-brand"
                                : "border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg"
                          }`}
                        >
                          {option.time}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <hr className="m-0 border-0 border-t border-rsvd-border" />
            <button
              type="button"
              disabled={!selectedTime || timeConfirmed}
              onClick={onConfirmTime}
              className="!mt-[17px] inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              시간 선택 완료
            </button>
          </div>
        </div>
      ) : null}

      {timeConfirmed && selectedDate && selectedTime ? (
        <div className="mt-[21px]">
          <div className="flex flex-col gap-1" aria-hidden="true">
            <hr className="m-0 border-0 border-t border-rsvd-border" />
            <hr className="m-0 border-0 border-t border-rsvd-border" />
          </div>
          <p className="mt-[22px] text-xs font-medium text-rsvd-text-muted">
            {reservationPartySizeHeading(
              spaceName,
              selectedDate,
              selectedTime,
            )}
          </p>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-8 gap-1.5">
              {partySizes.map((size) => {
                const isSelected = selectedPartySize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${size}명 선택`}
                    disabled={partyConfirmed}
                    onClick={() => onSelectPartySize(size)}
                    className={`inline-flex h-9 items-center justify-center rounded-xl border text-sm transition ${
                      isSelected
                        ? "border-rsvd-brand bg-rsvd-tint font-medium text-rsvd-brand"
                        : "border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg"
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
            <hr className="m-0 border-0 border-t border-rsvd-border" />
            <button
              type="button"
              disabled={selectedPartySize == null || partyConfirmed}
              onClick={onConfirmParty}
              className="!mt-[17px] inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              인원 선택 완료
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function isMonthBefore(a: Date, b: Date) {
  return (
    a.getFullYear() < b.getFullYear() ||
    (a.getFullYear() === b.getFullYear() && a.getMonth() < b.getMonth())
  );
}

function MonthNavTriangle({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 8 12"
      className="h-3 w-2"
      fill="currentColor"
    >
      {direction === "left" ? (
        <path d="M6.5 1.2v9.6L1.5 6 6.5 1.2z" />
      ) : (
        <path d="M1.5 1.2v9.6L6.5 6 1.5 1.2z" />
      )}
    </svg>
  );
}

function ariaLabelForDay(day: Date, availability: DayAvailability) {
  const label = formatFullDate(day);
  if (availability === "unavailable") {
    return `${label} 예약 불가`;
  }
  if (availability === "soldOut") {
    return `${label} 예약 마감`;
  }
  return `${label} 선택`;
}

function buildCalendarDays(monthStart: Date) {
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const firstWeekday = monthStart.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = [];

  for (let index = 0; index < firstWeekday; index += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, month, day));
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return cells;
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
  }).format(date);
}

function formatFullDate(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}
