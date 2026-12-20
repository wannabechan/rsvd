"use client";

import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import type { DayReservationRow } from "@/components/profile/owner-day-reservations-modal";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";

const OwnerDayReservationsModal = dynamic(
  () =>
    import("@/components/profile/owner-day-reservations-modal").then(
      (m) => m.OwnerDayReservationsModal,
    ),
  { ssr: false },
);

const GuestMemoModal = dynamic(
  () =>
    import("@/components/reservation-chat/guest-memo-modal").then(
      (m) => m.GuestMemoModal,
    ),
  { ssr: false },
);
import { SpaceCard } from "@/components/space/space-card";
import { HeartIcon } from "@/components/ui/heart-icon";
import {
  fetchGuestReservationRequestThreads,
  fetchOwnerReservationRequestThreads,
  fetchOwnerRsvClubHolds,
  fetchStaffReservationRequestThreads,
} from "@/data/reservation-request-client";
import { isGuestMemoSelfTarget } from "@/domain/guest-memo";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import { toDateKey, toSeoulDateKey } from "@/domain/reservation-availability";
import {
  OWNER_CALENDAR_TOGGLE_ARIA_LABEL,
  OWNER_CALENDAR_TOGGLE_OFF_LABEL,
  OWNER_CALENDAR_TOGGLE_ON_LABEL,
  OWNER_DAY_MODAL_CLUB_NAME_SUFFIX,
  OWNER_TODAY_RESERVATIONS_EMPTY_MESSAGE,
  UPCOMING_RESERVATIONS_EMPTY_MESSAGE,
  buildMonthCalendarDays,
  cardsForUpcomingReservations,
  formatProfileCalendarMonthLabel,
  formatUpcomingReservationsHeading,
  guestReservationCountsByDate,
  latestProfileCalendarAnchorDateKey,
  listGuestDayReservations,
  listOwnerStoreReservationHolds,
  listOwnerStoreReservationsForDate,
  listProfileCalendarMonthKeys,
  profileCalendarCurrentMonthKey,
  type UpcomingGuestReservation,
  listUpcomingApprovedGuestReservations,
  monthStartFromKey,
  ownerStoreReservationTeamCountsByDate,
  upcomingReservationDateKeySet,
  type UpcomingReservationSpaceCard,
} from "@/domain/profile-calendar";
import { compareOwnerDayModalReservations } from "@/domain/owner-day-modal";
import {
  clubHoldGuestEmail,
  defaultRsvClubHoldsDateRange,
  isClubHoldGuestEmail,
  mergeOwnerDayReservationsWithClubHolds,
  mergeOwnerTeamCountsWithClubHolds,
  RSV_CLUB_HOLDS_POLL_MS,
  type RsvClubNativeHold,
} from "@/domain/rsvclub-holds";

/** How many months before the current month are reachable by scrolling up. */
const PROFILE_CALENDAR_PAST_MONTH_COUNT = 2;
import type { SpaceItem } from "@/domain/space";
import { routes } from "@/lib/routes";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const RESERVED_HEART_SIZE_CLASS = "h-[1.575rem] w-[1.575rem]";

type ProfileCalendarPageProps = {
  spaces: SpaceItem[];
};

export function ProfileCalendarPage({ spaces }: ProfileCalendarPageProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isReady, isLoggedIn, user } = useAuth();
  const { startChat } = useReservationChat();
  const [ownerRecords, setOwnerRecords] = useState<ReservationRequestRecord[]>(
    [],
  );
  const [dayModalDateKey, setDayModalDateKey] = useState<string | null>(null);
  const [memoTarget, setMemoTarget] = useState<{
    spaceId: string;
    guestEmail: string;
    guestNickname: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [upcomingCards, setUpcomingCards] = useState<
    UpcomingReservationSpaceCard[]
  >([]);
  const [reservedDateKeys, setReservedDateKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [guestUpcoming, setGuestUpcoming] = useState<UpcomingGuestReservation[]>(
    [],
  );
  const [guestDayModalDateKey, setGuestDayModalDateKey] = useState<
    string | null
  >(null);
  const [ownerRsvdTeamCountsByDate, setOwnerRsvdTeamCountsByDate] = useState<
    Record<string, number>
  >({});
  const [clubNativeHolds, setClubNativeHolds] = useState<RsvClubNativeHold[]>(
    [],
  );
  /** First Club-holds pull while owner calendar is open (not interval refresh). */
  const [clubHoldsLoading, setClubHoldsLoading] = useState(false);
  /** Owner/staff store view: ON = store reservations, OFF = guest visits. */
  const [ownerCalendarOn, setOwnerCalendarOn] = useState(true);
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn && !loading));

  const canToggleOwnerCalendar = Boolean(
    user?.ownerVerified || user?.hasActiveStaffDesk,
  );
  /** Owner/staff always land in 사장님 달력 mode on page entry. */
  useEffect(() => {
    if (pathname !== routes.profileCalendar) {
      return;
    }
    if (user?.ownerVerified || user?.hasActiveStaffDesk) {
      setOwnerCalendarOn(true);
    }
  }, [pathname, user?.ownerVerified, user?.hasActiveStaffDesk]);
  const showOwnerStoreCalendar = canToggleOwnerCalendar && ownerCalendarOn;
  /** Staff-only viewers cannot open store chat; owners & supervisors can on their spaces. */
  const storeDayShowMessenger = Boolean(
    user?.ownerVerified || user?.hasActiveSupervisorDesk,
  );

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
      const storeThreadsTask = user?.ownerVerified
        ? fetchOwnerReservationRequestThreads({ view: "summary" })
        : user?.hasActiveStaffDesk
          ? fetchStaffReservationRequestThreads({ view: "summary" })
          : Promise.resolve(null);
      const [guestResult, storeResult] = await Promise.all([
        fetchGuestReservationRequestThreads({ view: "summary" }),
        storeThreadsTask,
      ]);
      if (cancelled) {
        return;
      }

      const upcoming = guestResult.ok
        ? listUpcomingApprovedGuestReservations(guestResult.requests)
        : [];
      const visitKeys = upcomingReservationDateKeySet(upcoming);
      const storeRecords = storeResult?.ok ? storeResult.requests : [];
      const rsvdCounts = storeResult?.ok
        ? ownerStoreReservationTeamCountsByDate(storeRecords)
        : {};

      setUpcomingCards(cardsForUpcomingReservations(upcoming, spacesById));
      setGuestUpcoming(upcoming);
      setReservedDateKeys(visitKeys);
      setOwnerRsvdTeamCountsByDate(rsvdCounts);
      setOwnerRecords(storeRecords);
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    isReady,
    isLoggedIn,
    spacesById,
    user?.ownerVerified,
    user?.hasActiveStaffDesk,
  ]);

  /** Club-native holds: refresh every 15s while owner calendar is open. */
  useEffect(() => {
    if (!isReady || !isLoggedIn || !canToggleOwnerCalendar) {
      setClubHoldsLoading(false);
      return;
    }
    if (!showOwnerStoreCalendar) {
      setClubHoldsLoading(false);
      return;
    }
    const controller = new AbortController();
    let settledInitial = false;
    setClubHoldsLoading(true);

    async function refreshClubHolds(isInitial: boolean) {
      if (typeof document !== "undefined" && document.hidden && !isInitial) {
        return;
      }
      const range = defaultRsvClubHoldsDateRange();
      const result = await fetchOwnerRsvClubHolds({
        ...range,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      if (result.ok) {
        setClubNativeHolds(result.holds);
      }
      if (isInitial && !settledInitial) {
        settledInitial = true;
        setClubHoldsLoading(false);
      }
    }

    function onVisibility() {
      if (!document.hidden) {
        void refreshClubHolds(false);
      }
    }

    // Immediate pull on open (entry / toggle on), then 15s while mounted.
    void refreshClubHolds(true);
    const timer = window.setInterval(() => {
      void refreshClubHolds(false);
    }, RSV_CLUB_HOLDS_POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    isReady,
    isLoggedIn,
    canToggleOwnerCalendar,
    showOwnerStoreCalendar,
  ]);

  const ownerRsvdHoldRows = useMemo(
    () =>
      listOwnerStoreReservationHolds(ownerRecords, new Date(), {
        includePast: true,
      }),
    [ownerRecords],
  );
  const ownerTeamCountsByDate = useMemo(
    () =>
      mergeOwnerTeamCountsWithClubHolds(
        ownerRsvdTeamCountsByDate,
        clubNativeHolds,
        ownerRsvdHoldRows,
      ),
    [ownerRsvdTeamCountsByDate, clubNativeHolds, ownerRsvdHoldRows],
  );
  const lastReservationDateKey = useMemo(
    () =>
      latestProfileCalendarAnchorDateKey(
        reservedDateKeys,
        ownerTeamCountsByDate,
      ),
    [reservedDateKeys, ownerTeamCountsByDate],
  );
  const todayKey = useMemo(() => toSeoulDateKey(new Date()), []);
  const currentMonthKey = useMemo(
    () => profileCalendarCurrentMonthKey(new Date()),
    [],
  );
  const monthKeys = useMemo(
    () =>
      listProfileCalendarMonthKeys(new Date(), lastReservationDateKey, {
        pastMonthCount: PROFILE_CALENDAR_PAST_MONTH_COUNT,
      }),
    [lastReservationDateKey],
  );
  const calendarScrollRef = useRef<HTMLDivElement | null>(null);
  const currentMonthRef = useRef<HTMLDivElement | null>(null);
  const [calendarAligned, setCalendarAligned] = useState(false);
  const guestCountsByDate = useMemo(
    () => guestReservationCountsByDate(guestUpcoming),
    [guestUpcoming],
  );
  const calendarReservedDateKeys = useMemo(
    () => (showOwnerStoreCalendar ? new Set<string>() : reservedDateKeys),
    [showOwnerStoreCalendar, reservedDateKeys],
  );
  const calendarGuestCountsByDate = useMemo(
    () => (showOwnerStoreCalendar ? {} : guestCountsByDate),
    [showOwnerStoreCalendar, guestCountsByDate],
  );
  const calendarOwnerTeamCountsByDate = useMemo(() => {
    if (!canToggleOwnerCalendar) {
      return {};
    }
    return showOwnerStoreCalendar ? ownerTeamCountsByDate : {};
  }, [
    canToggleOwnerCalendar,
    showOwnerStoreCalendar,
    ownerTeamCountsByDate,
  ]);

  const clubHoldByGuestEmail = useMemo(() => {
    const map = new Map<string, RsvClubNativeHold>();
    for (const hold of clubNativeHolds) {
      map.set(clubHoldGuestEmail(hold.id), hold);
    }
    return map;
  }, [clubNativeHolds]);

  const isDayModalPast = Boolean(dayModalDateKey && dayModalDateKey < todayKey);
  const dayModalReservations = useMemo(() => {
    if (!dayModalDateKey) {
      return [];
    }
    return mergeOwnerDayReservationsWithClubHolds(
      listOwnerStoreReservationsForDate(ownerRecords, dayModalDateKey),
      clubNativeHolds,
      dayModalDateKey,
    ).sort(compareOwnerDayModalReservations);
  }, [dayModalDateKey, ownerRecords, clubNativeHolds]);

  /** Owner-calendar mode: today's store + Club-native holds (one-line list). */
  const ownerTodayReservations = useMemo(
    () =>
      mergeOwnerDayReservationsWithClubHolds(
        listOwnerStoreReservationsForDate(ownerRecords, todayKey),
        clubNativeHolds,
        todayKey,
      ),
    [ownerRecords, clubNativeHolds, todayKey],
  );

  const dayModalRows: DayReservationRow[] = useMemo(() => {
    return dayModalReservations.map((row) => {
      const space = spacesById.get(row.spaceId);
      const fromClub = isClubHoldGuestEmail(row.guestEmail);
      const clubHold = fromClub
        ? clubHoldByGuestEmail.get(row.guestEmail) ?? null
        : null;
      return {
        key: `${row.spaceId}:${row.guestEmail}:${row.time}`,
        time: row.time,
        // 사장님 모달: 메인(첫줄) 예약자 닉네임, 보조(둘째줄) 매장명칭.
        spaceName: row.spaceName,
        nickname: row.guestNickname,
        partySize: row.partySize,
        contactPhone: clubHold?.guestPhone || null,
        fromClub,
        allowNicknameSelect:
          !fromClub &&
          !isGuestMemoSelfTarget(user?.email, row.guestEmail),
        // Club-native holds have no RSVD chat thread.
        showMessenger: Boolean(
          !fromClub &&
            !isDayModalPast &&
            (space?.viewerOwnsSpace || space?.viewerSupervisesSpace),
        ),
      };
    });
  }, [
    dayModalReservations,
    spacesById,
    clubHoldByGuestEmail,
    isDayModalPast,
    user?.email,
  ]);

  const guestDayRows: DayReservationRow[] = useMemo(() => {
    if (!guestDayModalDateKey) {
      return [];
    }
    return listGuestDayReservations(guestUpcoming, guestDayModalDateKey).map(
      (row) => {
        const space = spacesById.get(row.spaceId);
        return {
          key: `${row.spaceId}:${row.time}`,
          time: row.time,
          spaceName: row.spaceName,
          nickname: null,
          partySize: row.partySize,
          showMessenger: Boolean(
            !space?.viewerOwnsSpace &&
              !space?.viewerStaffsSpace &&
              !space?.viewerSupervisesSpace,
          ),
        };
      },
    );
  }, [guestDayModalDateKey, guestUpcoming, spacesById]);

  useLayoutEffect(() => {
    if (loading || (showOwnerStoreCalendar && clubHoldsLoading)) {
      setCalendarAligned(false);
      return;
    }
    const scroller = calendarScrollRef.current;
    const target = currentMonthRef.current;
    if (!scroller || !target) {
      return;
    }
    // Past months sit above; pin before paint so the first frame is current month.
    const scrollerTop = scroller.getBoundingClientRect().top;
    const targetTop = target.getBoundingClientRect().top;
    scroller.scrollTop += targetTop - scrollerTop - 22;
    setCalendarAligned(true);
  }, [
    loading,
    showOwnerStoreCalendar,
    clubHoldsLoading,
    currentMonthKey,
    monthKeys,
  ]);

  if (!isReady || !isLoggedIn) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  function openOwnerGuestMemo(row: DayReservationRow) {
    const reservation = dayModalReservations.find(
      (item) =>
        `${item.spaceId}:${item.guestEmail}:${item.time}` === row.key,
    );
    if (
      !reservation ||
      !reservation.guestEmail ||
      isClubHoldGuestEmail(reservation.guestEmail) ||
      isGuestMemoSelfTarget(user?.email, reservation.guestEmail)
    ) {
      return;
    }
    setDayModalDateKey(null);
    setMemoTarget({
      spaceId: reservation.spaceId,
      guestEmail: reservation.guestEmail,
      guestNickname: reservation.guestNickname,
    });
  }

  function openOwnerTodayGuestMemo(row: (typeof ownerTodayReservations)[number]) {
    if (
      !row.guestEmail ||
      isClubHoldGuestEmail(row.guestEmail) ||
      isGuestMemoSelfTarget(user?.email, row.guestEmail)
    ) {
      return;
    }
    setMemoTarget({
      spaceId: row.spaceId,
      guestEmail: row.guestEmail,
      guestNickname: row.guestNickname,
    });
  }

  function openOwnerMessenger(row: DayReservationRow) {
    const reservation = dayModalReservations.find(
      (item) =>
        `${item.spaceId}:${item.guestEmail}:${item.time}` === row.key,
    );
    if (!reservation || isClubHoldGuestEmail(reservation.guestEmail)) {
      return;
    }
    // Close the day modal before leaving so returning via back lands on
    // the calendar with the modal closed (even if the router restores
    // this page's state on back/forward navigation).
    setDayModalDateKey(null);
    startChat({
      spaceId: reservation.spaceId,
      spaceName: reservation.spaceName,
      asOwner: true,
      guestEmail: reservation.guestEmail,
      applicantNickname: reservation.guestNickname,
      returnPath: routes.profileCalendar,
    });
    router.push(routes.spaceDetail(reservation.spaceId));
  }

  function openGuestMessenger(row: DayReservationRow) {
    const reservation = guestDayModalDateKey
      ? listGuestDayReservations(guestUpcoming, guestDayModalDateKey).find(
          (item) => `${item.spaceId}:${item.time}` === row.key,
        )
      : undefined;
    if (!reservation) {
      return;
    }
    setGuestDayModalDateKey(null);
    startChat({
      spaceId: reservation.spaceId,
      spaceName: reservation.spaceName,
      asOwner: false,
      applicantNickname: user?.nickname || "",
      returnPath: routes.profileCalendar,
    });
    router.push(routes.spaceDetail(reservation.spaceId));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-rsvd-surface">
      <section
        aria-labelledby="upcoming-reservations-heading"
        className="shrink-0 px-4 pt-4"
      >
        <div className="mt-[3px] flex items-center gap-3">
          <h2
            id="upcoming-reservations-heading"
            className="min-w-0 flex-1 text-sm font-medium text-rsvd-text"
          >
            {formatUpcomingReservationsHeading(todayKey, {
              ownerStoreCalendar: showOwnerStoreCalendar,
            })}
          </h2>
          {canToggleOwnerCalendar ? (
            <OwnerCalendarToggle
              on={ownerCalendarOn}
              onToggle={() => {
                setOwnerCalendarOn((current) => !current);
                setDayModalDateKey(null);
                setGuestDayModalDateKey(null);
              }}
            />
          ) : null}
        </div>
        {loading || (showOwnerStoreCalendar && clubHoldsLoading) ? (
          <div className="mt-[17px]">
            <ChromeBodyLoadingMessage className="px-0 py-0" />
          </div>
        ) : showOwnerStoreCalendar ? (
          ownerTodayReservations.length > 0 ? (
            <ul className="mt-[17px] divide-y divide-rsvd-border text-[0.7875rem]">
              {ownerTodayReservations.map((row) => {
                const fromClub = isClubHoldGuestEmail(row.guestEmail);
                const memoSelf = isGuestMemoSelfTarget(
                  user?.email,
                  row.guestEmail,
                );
                return (
                  <li
                    key={`${row.spaceId}:${row.guestEmail}:${row.time}`}
                    className="flex items-center gap-2 py-2.5 text-rsvd-text"
                  >
                    <span className="w-12 shrink-0 tabular-nums font-medium">
                      {row.time}
                    </span>
                    <span className="min-w-0 flex-[1.2] truncate">
                      {fromClub ? (
                        <>
                          {row.guestNickname}
                          <span className="text-rsvd-text-muted">
                            {OWNER_DAY_MODAL_CLUB_NAME_SUFFIX}
                          </span>
                        </>
                      ) : memoSelf ? (
                        <span className="truncate">{row.guestNickname}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openOwnerTodayGuestMemo(row)}
                          className="inline-flex max-w-full items-baseline text-left text-rsvd-text transition hover:text-rsvd-brand"
                          aria-label={`${row.guestNickname} 님 메모 열기`}
                        >
                          <span className="truncate">{row.guestNickname}</span>
                          <sup
                            className="ml-0.5 shrink-0 text-[0.65em] leading-none"
                            aria-hidden="true"
                          >
                            *
                          </sup>
                        </button>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-rsvd-text-muted">
                      {row.spaceName}
                    </span>
                    <span className="shrink-0 tabular-nums text-rsvd-text-muted">
                      {row.partySize != null ? `${row.partySize}명` : "-"}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-[17px] text-[1.1375rem] leading-relaxed text-rsvd-text-muted">
              {OWNER_TODAY_RESERVATIONS_EMPTY_MESSAGE}
            </p>
          )
        ) : upcomingCards.length > 0 ? (
          <div className="mt-[17px] grid grid-cols-2 gap-x-3 gap-y-[26px]">
            {upcomingCards.map((card) => (
              <SpaceCard
                key={card.space.id}
                space={card.space}
                heartOutline={!card.space.likedByCurrentUser}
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
        Only the calendar column scrolls. Past months sit above the current
        month; layout effect pins scroll before paint (hidden until aligned).
      */}
      <div className="mt-[30px] flex min-h-0 flex-1 flex-col overflow-hidden">
        <hr
          className="m-0 w-full shrink-0 border-0 border-t border-rsvd-border"
          aria-hidden="true"
        />
        <div
          ref={calendarScrollRef}
          className={`min-h-0 flex-1 overflow-y-auto bg-gradient-to-b from-rsvd-bg to-rsvd-surface pb-24 ${
            calendarAligned ? "" : "invisible"
          }`}
        >
          <section aria-label="예약 캘린더" className="space-y-8 px-4 pt-[30px]">
            {monthKeys.map((monthKey) => {
              const monthStart = monthStartFromKey(monthKey);
              if (!monthStart) {
                return null;
              }
              const isCurrentMonth = monthKey === currentMonthKey;
              return (
                <div
                  key={monthKey}
                  ref={isCurrentMonth ? currentMonthRef : undefined}
                >
                  <ProfileMonthCalendar
                    monthStart={monthStart}
                    todayKey={todayKey}
                    reservedDateKeys={calendarReservedDateKeys}
                    guestCountsByDate={calendarGuestCountsByDate}
                    ownerTeamCountsByDate={calendarOwnerTeamCountsByDate}
                    onSelectTeamDate={setDayModalDateKey}
                    onSelectGuestDate={setGuestDayModalDateKey}
                  />
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {dayModalDateKey && dayModalRows.length > 0 ? (
        <OwnerDayReservationsModal
          dateKey={dayModalDateKey}
          rows={dayModalRows}
          onOpenMessenger={openOwnerMessenger}
          onSelectNickname={openOwnerGuestMemo}
          onClose={() => setDayModalDateKey(null)}
          showMessenger={!isDayModalPast && storeDayShowMessenger}
          spaceGroupDividers
        />
      ) : null}
      {guestDayModalDateKey && guestDayRows.length > 0 ? (
        <OwnerDayReservationsModal
          dateKey={guestDayModalDateKey}
          rows={guestDayRows}
          onOpenMessenger={openGuestMessenger}
          onClose={() => setGuestDayModalDateKey(null)}
        />
      ) : null}
      {memoTarget ? (
        <GuestMemoModal
          open={Boolean(memoTarget)}
          spaceId={memoTarget.spaceId}
          guestEmail={memoTarget.guestEmail}
          guestNickname={memoTarget.guestNickname}
          currentUserEmail={user?.email ?? ""}
          onClose={() => setMemoTarget(null)}
        />
      ) : null}
    </div>
  );
}

function OwnerCalendarToggle({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <span
        className={`-translate-x-[1px] text-[0.6875rem] leading-none ${
          on ? "text-rsvd-text-muted" : "text-rsvd-text"
        }`}
      >
        {OWNER_CALENDAR_TOGGLE_OFF_LABEL}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={OWNER_CALENDAR_TOGGLE_ARIA_LABEL}
        onClick={onToggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          on ? "bg-rsvd-brand" : "bg-rsvd-border"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
            on ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
      <span
        className={`text-[0.6875rem] leading-none ${
          on ? "text-rsvd-text" : "text-rsvd-text-muted"
        }`}
      >
        {OWNER_CALENDAR_TOGGLE_ON_LABEL}
      </span>
    </div>
  );
}

const ProfileMonthCalendar = memo(function ProfileMonthCalendar({
  monthStart,
  todayKey,
  reservedDateKeys,
  guestCountsByDate,
  ownerTeamCountsByDate,
  onSelectTeamDate,
  onSelectGuestDate,
}: {
  monthStart: Date;
  todayKey: string;
  reservedDateKeys: ReadonlySet<string>;
  guestCountsByDate: Readonly<Record<string, number>>;
  ownerTeamCountsByDate: Readonly<Record<string, number>>;
  onSelectTeamDate: (dateKey: string) => void;
  onSelectGuestDate: (dateKey: string) => void;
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
          const isPast = dateKey < todayKey;
          const isVisitReserved = reservedDateKeys.has(dateKey);
          const teamCount = ownerTeamCountsByDate[dateKey] ?? 0;
          const showTeams = teamCount > 0;
          const visitCount = guestCountsByDate[dateKey] ?? 0;
          const showVisitCount = visitCount >= 2;
          // Owner store teams replace the day glyph (and beat visit heart).
          const ariaParts = [`${label} ${day.getDate()}일`];
          if (showTeams) {
            ariaParts.push(`예약 ${teamCount}팀`);
          } else if (isVisitReserved) {
            ariaParts.push(
              showVisitCount
                ? `내 방문 예약 ${visitCount}건`
                : "내 방문 예약",
            );
          }
          if (isToday) {
            ariaParts.push("오늘");
          }
          return (
            <div
              key={dateKey}
              className={`relative flex h-9 items-center justify-center overflow-visible text-sm ${
                showTeams
                  ? isPast
                    ? "text-rsvd-text-muted"
                    : "text-rsvd-danger"
                  : isVisitReserved
                    ? "text-rsvd-danger"
                    : isToday
                      ? "font-medium text-rsvd-brand"
                      : "text-rsvd-text-muted"
              }`}
              aria-label={ariaParts.join(", ")}
            >
              {isToday ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-rsvd-brand"
                />
              ) : null}
              {showTeams ? (
                <button
                  type="button"
                  onClick={() => onSelectTeamDate(dateKey)}
                  aria-label={`${label} ${day.getDate()}일 예약 ${teamCount}팀 현황`}
                  className={`h-full w-full text-center text-[0.605rem] font-bold leading-none tracking-tight ${
                    isPast
                      ? "text-rsvd-text-muted line-through"
                      : "text-rsvd-danger"
                  }`}
                >
                  예약 {teamCount}팀
                </button>
              ) : showVisitCount ? (
                <button
                  type="button"
                  onClick={() => onSelectGuestDate(dateKey)}
                  aria-label={`${label} ${day.getDate()}일 방문 예약 ${visitCount}건 목록`}
                  className={`inline-flex items-center justify-center ${RESERVED_HEART_SIZE_CLASS}`}
                >
                  <span
                    className={`relative inline-flex items-center justify-center ${RESERVED_HEART_SIZE_CLASS}`}
                  >
                    <HeartIcon
                      filled
                      strokeWidth={1.5}
                      className={`text-rsvd-danger ${RESERVED_HEART_SIZE_CLASS}`}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 inline-flex items-center justify-center text-[0.675rem] font-bold leading-none text-rsvd-surface"
                    >
                      {visitCount}
                    </span>
                  </span>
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
});
