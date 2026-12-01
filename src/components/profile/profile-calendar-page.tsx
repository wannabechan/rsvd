"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { SpaceCard } from "@/components/space/space-card";
import { fetchGuestReservationRequestThreads } from "@/data/reservation-request-client";
import { toDateKey } from "@/domain/reservation-availability";
import {
  UPCOMING_RESERVATIONS_EMPTY_MESSAGE,
  UPCOMING_RESERVATIONS_SECTION_TITLE,
  buildMonthCalendarDays,
  formatProfileCalendarMonthLabel,
  listProfileCalendarMonthKeys,
  listUpcomingApprovedGuestReservations,
  monthStartFromKey,
  spacesForUpcomingReservations,
  upcomingReservationDateKeySet,
} from "@/domain/profile-calendar";
import type { SpaceItem } from "@/domain/space";
import { routes } from "@/lib/routes";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

type ProfileCalendarPageProps = {
  spaces: SpaceItem[];
};

export function ProfileCalendarPage({ spaces }: ProfileCalendarPageProps) {
  const router = useRouter();
  const { isReady, isLoggedIn } = useAuth();
  const [loading, setLoading] = useState(true);
  const [upcomingSpaces, setUpcomingSpaces] = useState<SpaceItem[]>([]);
  const [reservedDateKeys, setReservedDateKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [lastReservationDateKey, setLastReservationDateKey] = useState<
    string | null
  >(null);

  const spacesById = useMemo(() => {
    const map = new Map<string, SpaceItem>();
    for (const space of spaces) {
      map.set(space.id, space);
    }
    return map;
  }, [spaces]);

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  useEffect(() => {
    if (!isReady || !isLoggedIn) {
      return;
    }
    let cancelled = false;

    async function load() {
      setLoading(true);
      const result = await fetchGuestReservationRequestThreads();
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setUpcomingSpaces([]);
        setReservedDateKeys(new Set());
        setLastReservationDateKey(null);
        setLoading(false);
        return;
      }
      const upcoming = listUpcomingApprovedGuestReservations(result.requests);
      setUpcomingSpaces(spacesForUpcomingReservations(upcoming, spacesById));
      setReservedDateKeys(upcomingReservationDateKeySet(upcoming));
      setLastReservationDateKey(
        upcoming.length > 0 ? upcoming[upcoming.length - 1]!.dateKey : null,
      );
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, spacesById]);

  const monthKeys = useMemo(
    () => listProfileCalendarMonthKeys(new Date(), lastReservationDateKey),
    [lastReservationDateKey],
  );
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  if (!isReady || !isLoggedIn) {
    return (
      <div className="flex flex-1 flex-col px-4 py-10">
        <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-rsvd-surface">
      <div className="px-4 pb-24 pt-4">
        <section aria-labelledby="upcoming-reservations-heading">
          <h2
            id="upcoming-reservations-heading"
            className="mt-[3px] text-sm font-medium text-rsvd-text"
          >
            {UPCOMING_RESERVATIONS_SECTION_TITLE}
          </h2>
          {loading ? (
            <p className="mt-[17px] text-sm text-rsvd-text-muted">불러오는 중…</p>
          ) : upcomingSpaces.length > 0 ? (
            <div className="mt-[17px] grid grid-cols-2 gap-x-3 gap-y-[26px]">
              {upcomingSpaces.map((space) => (
                <SpaceCard key={space.id} space={space} />
              ))}
            </div>
          ) : (
            <p className="mt-[17px] text-[1.1375rem] leading-relaxed text-rsvd-text-muted">
              {UPCOMING_RESERVATIONS_EMPTY_MESSAGE}
            </p>
          )}
        </section>

        {/*
          Same full-bleed ivory wash as home: rule + fade through the first
          calendar block (--rsvd-bg on the white shell).
        */}
        <div className="mt-[30px] -mx-4 bg-gradient-to-b from-rsvd-bg to-transparent">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          <div className="px-4">
            <section aria-label="예약 캘린더" className="mt-[30px] space-y-8 pb-6">
              {monthKeys.map((monthKey) => {
                const monthStart = monthStartFromKey(monthKey);
                if (!monthStart) {
                  return null;
                }
                return (
                  <ProfileMonthCalendar
                    key={monthKey}
                    monthStart={monthStart}
                    todayKey={todayKey}
                    reservedDateKeys={reservedDateKeys}
                  />
                );
              })}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileMonthCalendar({
  monthStart,
  todayKey,
  reservedDateKeys,
}: {
  monthStart: Date;
  todayKey: string;
  reservedDateKeys: ReadonlySet<string>;
}) {
  const days = buildMonthCalendarDays(monthStart);
  const label = formatProfileCalendarMonthLabel(monthStart);

  return (
    <div>
      <h3 className="text-sm font-medium text-rsvd-text">{label}</h3>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((weekday) => (
          <div
            key={weekday}
            className="flex h-8 items-center justify-center text-[0.7rem] text-rsvd-text-muted"
          >
            {weekday}
          </div>
        ))}
        {days.map((day, index) => {
          if (!day) {
            return <div key={`pad-${index}`} className="h-9" aria-hidden />;
          }
          const dateKey = toDateKey(day);
          const isToday = dateKey === todayKey;
          const isReserved = reservedDateKeys.has(dateKey);
          return (
            <div
              key={dateKey}
              className={`flex h-9 items-center justify-center overflow-visible rounded-full text-sm ${
                isReserved
                  ? "bg-rsvd-tint font-medium text-rsvd-brand"
                  : isToday
                    ? "font-medium text-rsvd-brand"
                    : "text-rsvd-text-muted"
              }`}
              aria-label={
                isReserved
                  ? `${label} ${day.getDate()}일 예약`
                  : `${label} ${day.getDate()}일`
              }
            >
              {isToday ? (
                <span className="text-[0.55rem] font-bold leading-none tracking-tight">
                  TODAY
                </span>
              ) : (
                day.getDate()
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
