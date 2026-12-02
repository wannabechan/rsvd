"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { OwnerDayReservationsModal } from "@/components/profile/owner-day-reservations-modal";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { SpaceCard } from "@/components/space/space-card";
import { HeartIcon } from "@/components/ui/heart-icon";
import {
  fetchGuestReservationRequestThreads,
  fetchOwnerReservationRequestThreads,
} from "@/data/reservation-request-client";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import { toDateKey } from "@/domain/reservation-availability";
import {
  UPCOMING_RESERVATIONS_EMPTY_MESSAGE,
  UPCOMING_RESERVATIONS_SECTION_TITLE,
  buildMonthCalendarDays,
  cardsForUpcomingReservations,
  formatProfileCalendarMonthLabel,
  latestProfileCalendarAnchorDateKey,
  listOwnerStoreReservationsForDate,
  parseProfileCalendarDayParam,
  listProfileCalendarMonthKeys,
  type OwnerStoreDayReservation,
  listUpcomingApprovedGuestReservations,
  monthStartFromKey,
  ownerStoreReservationTeamCountsByDate,
  upcomingReservationDateKeySet,
  type UpcomingReservationSpaceCard,
} from "@/domain/profile-calendar";
import type { SpaceItem } from "@/domain/space";
import { routes } from "@/lib/routes";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const RESERVED_HEART_SIZE_CLASS = "h-[1.05rem] w-[1.05rem]";

type ProfileCalendarPageProps = {
  spaces: SpaceItem[];
};

export function ProfileCalendarPage({ spaces }: ProfileCalendarPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isReady, isLoggedIn, user } = useAuth();
  const { startChat } = useReservationChat();
  const [ownerRecords, setOwnerRecords] = useState<ReservationRequestRecord[]>(
    [],
  );
  const dayModalDateKey = parseProfileCalendarDayParam(searchParams.get("day"));
  const [loading, setLoading] = useState(true);
  const [upcomingCards, setUpcomingCards] = useState<
    UpcomingReservationSpaceCard[]
  >([]);
  const [reservedDateKeys, setReservedDateKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [ownerTeamCountsByDate, setOwnerTeamCountsByDate] = useState<
    Record<string, number>
  >({});
  const [lastReservationDateKey, setLastReservationDateKey] = useState<
    string | null
  >(null);
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn && !loading));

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
      const [guestResult, ownerResult] = await Promise.all([
        fetchGuestReservationRequestThreads(),
        user?.ownerVerified
          ? fetchOwnerReservationRequestThreads()
          : Promise.resolve(null),
      ]);
      if (cancelled) {
        return;
      }

      const upcoming = guestResult.ok
        ? listUpcomingApprovedGuestReservations(guestResult.requests)
        : [];
      const visitKeys = upcomingReservationDateKeySet(upcoming);
      const ownerCounts =
        ownerResult?.ok
          ? ownerStoreReservationTeamCountsByDate(ownerResult.requests)
          : {};

      setUpcomingCards(cardsForUpcomingReservations(upcoming, spacesById));
      setReservedDateKeys(visitKeys);
      setOwnerTeamCountsByDate(ownerCounts);
      setOwnerRecords(ownerResult?.ok ? ownerResult.requests : []);
      setLastReservationDateKey(
        latestProfileCalendarAnchorDateKey(visitKeys, ownerCounts),
      );
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, spacesById, user?.ownerVerified]);

  const monthKeys = useMemo(
    () => listProfileCalendarMonthKeys(new Date(), lastReservationDateKey),
    [lastReservationDateKey],
  );
  const firstMonthKey = monthKeys[0] ?? null;
  const restMonthKeys = monthKeys.slice(1);
  const firstMonthStart = firstMonthKey
    ? monthStartFromKey(firstMonthKey)
    : null;
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  if (!isReady || !isLoggedIn) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  const dayModalReservations = dayModalDateKey
    ? listOwnerStoreReservationsForDate(ownerRecords, dayModalDateKey)
    : [];

  function openDayModal(dateKey: string) {
    router.push(routes.profileCalendarDay(dateKey), { scroll: false });
  }

  function closeDayModal() {
    router.replace(routes.profileCalendar, { scroll: false });
  }

  function openOwnerMessenger(reservation: OwnerStoreDayReservation) {
    startChat({
      spaceId: reservation.spaceId,
      spaceName: reservation.spaceName,
      asOwner: true,
      guestEmail: reservation.guestEmail,
      applicantNickname: reservation.guestNickname,
      // Header back lands on the ?day= entry, so the same date modal reopens.
      returnPath: dayModalDateKey
        ? routes.profileCalendarDay(dayModalDateKey)
        : routes.profileCalendar,
    });
    router.push(routes.spaceDetail(reservation.spaceId));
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
            <div className="mt-[17px]">
              <ChromeBodyLoadingMessage className="px-0 py-0" />
            </div>
          ) : upcomingCards.length > 0 ? (
            <div className="mt-[17px] grid grid-cols-2 gap-x-3 gap-y-[26px]">
              {upcomingCards.map((card) => (
                <SpaceCard
                  key={card.space.id}
                  space={card.space}
                  slotLabel={card.slotLabel}
                  slotLabelBlink={card.slotLabelBlink}
                  showReservedMark
                  chatReturnPath={routes.profileCalendar}
                />
              ))}
            </div>
          ) : (
            <p className="mt-[17px] text-[1.1375rem] leading-relaxed text-rsvd-text-muted">
              {UPCOMING_RESERVATIONS_EMPTY_MESSAGE}
            </p>
          )}
        </section>

        {/*
          Ivory wash only through the first month calendar, resolving to white
          (--rsvd-surface) at that calendar’s bottom. Later months stay on white.
        */}
        <div className="mt-[30px] -mx-4 bg-gradient-to-b from-rsvd-bg to-rsvd-surface">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          <div className="px-4">
            <section aria-label="예약 캘린더" className="mt-[30px]">
              {firstMonthKey && firstMonthStart ? (
                <ProfileMonthCalendar
                  key={firstMonthKey}
                  monthStart={firstMonthStart}
                  todayKey={todayKey}
                  reservedDateKeys={reservedDateKeys}
                  ownerTeamCountsByDate={ownerTeamCountsByDate}
                  onSelectTeamDate={openDayModal}
                />
              ) : null}
            </section>
          </div>
        </div>

        {restMonthKeys.length > 0 ? (
          <div className="mt-8 space-y-8 bg-rsvd-surface pb-6">
            {restMonthKeys.map((monthKey) => {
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
                  ownerTeamCountsByDate={ownerTeamCountsByDate}
                  onSelectTeamDate={openDayModal}
                />
              );
            })}
          </div>
        ) : null}
      </div>

      {dayModalDateKey && dayModalReservations.length > 0 ? (
        <OwnerDayReservationsModal
          dateKey={dayModalDateKey}
          reservations={dayModalReservations}
          onOpenMessenger={openOwnerMessenger}
          onClose={closeDayModal}
        />
      ) : null}
    </div>
  );
}

function ProfileMonthCalendar({
  monthStart,
  todayKey,
  reservedDateKeys,
  ownerTeamCountsByDate,
  onSelectTeamDate,
}: {
  monthStart: Date;
  todayKey: string;
  reservedDateKeys: ReadonlySet<string>;
  ownerTeamCountsByDate: Readonly<Record<string, number>>;
  onSelectTeamDate: (dateKey: string) => void;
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
            return <div key={`pad-${index}`} className="min-h-9" aria-hidden />;
          }
          const dateKey = toDateKey(day);
          const isToday = dateKey === todayKey;
          const isVisitReserved = reservedDateKeys.has(dateKey);
          const teamCount = ownerTeamCountsByDate[dateKey] ?? 0;
          const showTeams = teamCount > 0;
          // Owner store teams replace the day glyph (and beat visit heart).
          const ariaParts = [`${label} ${day.getDate()}일`];
          if (showTeams) {
            ariaParts.push(`단골 ${teamCount}팀`);
          } else if (isVisitReserved) {
            ariaParts.push("내 방문 예약");
          }
          return (
            <div
              key={dateKey}
              className={`flex h-9 items-center justify-center overflow-visible text-sm ${
                showTeams || isVisitReserved
                  ? "text-rsvd-danger"
                  : isToday
                    ? "font-medium text-rsvd-brand"
                    : "text-rsvd-text-muted"
              }`}
              aria-label={ariaParts.join(", ")}
            >
              {showTeams ? (
                <button
                  type="button"
                  onClick={() => onSelectTeamDate(dateKey)}
                  aria-label={`${label} ${day.getDate()}일 단골 ${teamCount}팀 예약 현황`}
                  className="h-full w-full text-center text-[0.605rem] font-bold leading-none tracking-tight text-rsvd-danger"
                >
                  단골 {teamCount}팀
                </button>
              ) : isVisitReserved ? (
                <span
                  className={`inline-flex items-center justify-center ${RESERVED_HEART_SIZE_CLASS}`}
                >
                  <HeartIcon
                    filled
                    strokeWidth={1.5}
                    className={`text-rsvd-danger ${RESERVED_HEART_SIZE_CLASS}`}
                  />
                </span>
              ) : isToday ? (
                <span className="text-[0.605rem] font-bold leading-none tracking-tight">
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
