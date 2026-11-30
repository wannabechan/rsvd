"use client";

import { useMemo, useState } from "react";
import {
  bookingWindowRange,
  dayAvailability,
  listBookableTimeGroups,
  startOfLocalDay,
  toDateKey,
  type DayAvailability,
  type ReservationOccupancyMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

type ReservationDateCalendarProps = {
  booking: SpaceBookingRules;
  /** Reserved counts keyed by `${date}T${HH:mm}`. Defaults to empty. */
  occupancy?: ReservationOccupancyMap;
  selectedDate: string | null;
  selectedTime: string | null;
  onSelectDate: (dateKey: string) => void;
  onSelectTime: (time: string) => void;
};

export function ReservationDateCalendar({
  booking,
  occupancy = {},
  selectedDate,
  selectedTime,
  onSelectDate,
  onSelectTime,
}: ReservationDateCalendarProps) {
  const today = useMemo(() => startOfLocalDay(new Date()), []);
  const window = useMemo(
    () => bookingWindowRange(booking, today),
    [booking, today],
  );
  const [viewMonth, setViewMonth] = useState(() =>
    new Date(window.start.getFullYear(), window.start.getMonth(), 1),
  );

  const days = useMemo(() => buildCalendarDays(viewMonth), [viewMonth]);
  const monthLabel = formatMonthLabel(viewMonth);
  const canGoPrev =
    viewMonth.getFullYear() > window.start.getFullYear() ||
    (viewMonth.getFullYear() === window.start.getFullYear() &&
      viewMonth.getMonth() > window.start.getMonth());
  const lastMonth = new Date(
    window.end.getFullYear(),
    window.end.getMonth(),
    1,
  );
  const canGoNext =
    viewMonth.getFullYear() < lastMonth.getFullYear() ||
    (viewMonth.getFullYear() === lastMonth.getFullYear() &&
      viewMonth.getMonth() < lastMonth.getMonth());

  const timeGroups = useMemo(() => {
    if (!selectedDate) {
      return [];
    }
    if (dayAvailability(booking, selectedDate, today, occupancy) !== "available") {
      return [];
    }
    return listBookableTimeGroups(booking, selectedDate, occupancy);
  }, [booking, occupancy, selectedDate, today]);

  return (
    <div
      className="w-full max-w-[20rem] rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
      aria-label="예약 희망일 선택"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="이전 달"
          disabled={!canGoPrev}
          onClick={() => {
            setViewMonth(
              (current) =>
                new Date(current.getFullYear(), current.getMonth() - 1, 1),
            );
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-rsvd-brand transition hover:bg-rsvd-tint disabled:text-rsvd-disabled-text disabled:hover:bg-transparent"
        >
          ‹
        </button>
        <p className="text-sm font-medium text-rsvd-text">{monthLabel}</p>
        <button
          type="button"
          aria-label="다음 달"
          disabled={!canGoNext}
          onClick={() => {
            setViewMonth(
              (current) =>
                new Date(current.getFullYear(), current.getMonth() + 1, 1),
            );
          }}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-rsvd-brand transition hover:bg-rsvd-tint disabled:text-rsvd-disabled-text disabled:hover:bg-transparent"
        >
          ›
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

      <div className="grid grid-cols-7 gap-1">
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
          );
          const isSelected = selectedDate === dateKey;
          const isToday = toDateKey(today) === dateKey;
          const selectable = availability === "available";

          return (
            <button
              key={dateKey}
              type="button"
              disabled={!selectable}
              aria-label={ariaLabelForDay(day, availability)}
              aria-pressed={isSelected}
              onClick={() => onSelectDate(dateKey)}
              className={`relative inline-flex h-9 items-center justify-center rounded-full text-sm transition ${
                isSelected
                  ? "border border-rsvd-brand bg-rsvd-tint font-medium text-rsvd-brand"
                  : availability === "unavailable"
                    ? "cursor-not-allowed text-rsvd-disabled-text"
                    : availability === "soldOut"
                      ? "cursor-not-allowed text-rsvd-text"
                      : `border border-transparent text-rsvd-text hover:border-rsvd-border hover:bg-rsvd-surface ${
                          isToday ? "font-medium text-rsvd-brand" : ""
                        }`
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                {day.getDate()}
                {availability === "soldOut" ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center text-[1.05rem] font-medium leading-none text-rsvd-danger"
                  >
                    ×
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDate && timeGroups.length > 0 ? (
        <div className="mt-3 space-y-3 border-t border-rsvd-border pt-3">
          <p className="text-xs font-medium text-rsvd-text-muted">
            예약 희망 시간
          </p>
          {timeGroups.map((group) => (
            <div key={group.slotId} className="space-y-1.5">
              {timeGroups.length > 1 ? (
                <p className="text-[0.7rem] text-rsvd-text-muted">
                  {group.start} – {group.end}
                </p>
              ) : null}
              <div className="grid grid-cols-4 gap-1.5">
                {group.times.map((option) => {
                  const isTimeSelected = selectedTime === option.time;
                  return (
                    <button
                      key={`${group.slotId}-${option.time}`}
                      type="button"
                      aria-pressed={isTimeSelected}
                      aria-label={`${option.time} 선택`}
                      onClick={() => onSelectTime(option.time)}
                      className={`inline-flex h-9 items-center justify-center rounded-xl border text-sm transition ${
                        isTimeSelected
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
          ))}
        </div>
      ) : null}
    </div>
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
