import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampRsvClubHoldsDateRange,
  clubHoldGuestEmail,
  defaultRsvClubHoldsDateRange,
  filterRsvClubHoldsByDateRange,
  isClubHoldGuestEmail,
  mergeCachedRsvClubHolds,
  mergeOwnerDayReservationsWithClubHolds,
  mergeOwnerTeamCountsWithClubHolds,
  parseRsvClubNativeHolds,
  RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS,
  RSV_CLUB_HOLDS_MAX_RANGE_DAYS,
  RSV_CLUB_HOLDS_PAST_RETENTION_DAYS,
  type RsvClubNativeHold,
} from "./rsvclub-holds.ts";
import { toSeoulDateKey } from "./reservation-availability.ts";

function hold(
  partial: Partial<RsvClubNativeHold> & Pick<RsvClubNativeHold, "id" | "dateKey">,
): RsvClubNativeHold {
  return {
    spaceId: "s1",
    spaceName: "한옥",
    time: "18:00",
    guestCount: 2,
    guestName: "민수",
    guestPhone: "",
    ...partial,
  };
}

describe("rsvclub-holds merge", () => {
  it("parses holds and skips source=rsvd rows", () => {
    const holds = parseRsvClubNativeHolds(
      [
        {
          id: "1",
          date: "2026-12-20",
          startTime: "18:00",
          guestCount: 2,
          guestName: "민수",
          guestPhone: "010-1111-2222",
        },
        {
          id: "2",
          date: "2026-12-20",
          startTime: "19:00",
          guestCount: 3,
          guestName: "하늘 | rsvd.",
          source: "rsvd",
        },
      ],
      { spaceId: "s1", spaceName: "한옥" },
    );
    assert.equal(holds.length, 1);
    assert.equal(holds[0]?.guestName, "민수");
    assert.equal(holds[0]?.guestPhone, "010-1111-2222");
  });

  it("merges team counts without dropping RSVD counts", () => {
    const merged = mergeOwnerTeamCountsWithClubHolds(
      { "2026-12-20": 1, "2026-12-21": 2 },
      [
        {
          id: "c1",
          spaceId: "s1",
          spaceName: "한옥",
          dateKey: "2026-12-20",
          time: "18:00",
          guestCount: 2,
          guestName: "민수",
          guestPhone: "",
        },
      ],
    );
    assert.equal(merged["2026-12-20"], 2);
    assert.equal(merged["2026-12-21"], 2);
  });

  it("dedupes Club holds that match an RSVD synced booking", () => {
    const rsvdRows = [
      {
        spaceId: "s1",
        spaceName: "한옥",
        guestEmail: "a@x.com",
        guestNickname: "하늘",
        dateKey: "2026-12-20",
        time: "19:00",
        partySize: 3,
        rsvClubReservationId: "club-dup",
      },
    ];
    const holds = [
      {
        id: "club-dup",
        spaceId: "s1",
        spaceName: "한옥",
        dateKey: "2026-12-20",
        time: "19:00",
        guestCount: 3,
        guestName: "하늘 | rsvd.",
        guestPhone: "",
      },
      {
        id: "club-other",
        spaceId: "s1",
        spaceName: "한옥",
        dateKey: "2026-12-20",
        time: "18:00",
        guestCount: 2,
        guestName: "민수",
        guestPhone: "",
      },
    ];
    const counts = mergeOwnerTeamCountsWithClubHolds(
      { "2026-12-20": 1 },
      holds,
      rsvdRows,
    );
    assert.equal(counts["2026-12-20"], 2);
    const day = mergeOwnerDayReservationsWithClubHolds(
      rsvdRows,
      holds,
      "2026-12-20",
    );
    assert.equal(day.length, 2);
    assert.equal(
      day.some((row) => row.guestEmail === "club-hold:club-dup"),
      false,
    );
  });

  it("clamps holds date range to max span", () => {
    const clamped = clampRsvClubHoldsDateRange("2026-01-01", "2027-12-31");
    assert.ok(clamped);
    assert.equal(clamped.fromDateKey, "2026-01-01");
    assert.equal(
      clamped.toDateKey <= "2026-01-01" ||
        clamped.toDateKey.length === 10,
      true,
    );
    // Span must not exceed max days from from-date.
    const from = new Date(`${clamped.fromDateKey}T12:00:00+09:00`);
    const to = new Date(`${clamped.toDateKey}T12:00:00+09:00`);
    const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
    assert.ok(days <= RSV_CLUB_HOLDS_MAX_RANGE_DAYS);
    assert.equal(clampRsvClubHoldsDateRange("bad", "2026-01-02"), null);
  });

  it("default range keeps ~2 months past and 120d future (Seoul)", () => {
    const now = new Date("2026-12-18T12:00:00+09:00");
    const range = defaultRsvClubHoldsDateRange(now);
    assert.equal(range.fromDateKey, "2026-10-19");
    assert.equal(range.toDateKey, "2027-04-17");
    assert.equal(RSV_CLUB_HOLDS_PAST_RETENTION_DAYS, 60);
    assert.equal(RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS, 120);
    assert.equal(
      RSV_CLUB_HOLDS_MAX_RANGE_DAYS,
      RSV_CLUB_HOLDS_PAST_RETENTION_DAYS + RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS,
    );
    assert.equal(toSeoulDateKey(now), "2026-12-18");
  });

  it("merges day modal rows sorted by time then store name", () => {
    const rows = mergeOwnerDayReservationsWithClubHolds(
      [
        {
          spaceId: "s1",
          spaceName: "한옥",
          guestEmail: "a@x.com",
          guestNickname: "RSVD손님",
          dateKey: "2026-12-20",
          time: "19:00",
          partySize: 2,
        },
        {
          spaceId: "s2",
          spaceName: "나루",
          guestEmail: "b@x.com",
          guestNickname: "같은시간",
          dateKey: "2026-12-20",
          time: "18:00",
          partySize: 2,
        },
      ],
      [
        {
          id: "c1",
          spaceId: "s3",
          spaceName: "다온",
          dateKey: "2026-12-20",
          time: "18:00",
          guestCount: 3,
          guestName: "Club손님",
          guestPhone: "01012345678",
        },
      ],
      "2026-12-20",
    );
    assert.equal(rows.length, 3);
    assert.equal(rows[0]?.time, "18:00");
    assert.equal(rows[0]?.spaceName, "나루");
    assert.equal(rows[1]?.time, "18:00");
    assert.equal(rows[1]?.spaceName, "다온");
    assert.equal(rows[2]?.time, "19:00");
    assert.equal(isClubHoldGuestEmail(rows[1]!.guestEmail), true);
    assert.equal(clubHoldGuestEmail("c1"), "club-hold:c1");
  });

  it("keeps Seoul-yesterday when Club omits it and todayKey is Seoul today", () => {
    // Regresses UTC-midnight bug: Seoul 12/18 00:00–08:59 is still UTC 12/17;
    // todayKey must be Seoul so 12/17 is retained, not treated as “today”.
    const merged = mergeCachedRsvClubHolds({
      cached: [
        hold({ id: "dec16", dateKey: "2026-12-16", time: "19:00" }),
        hold({ id: "dec17", dateKey: "2026-12-17", time: "19:00" }),
      ],
      fetched: [],
      fromDateKey: "2026-12-01",
      toDateKey: "2027-04-01",
      todayKey: "2026-12-18",
      spaceId: "s1",
      spaceName: "한옥",
    });
    assert.deepEqual(
      merged.map((row) => row.id).sort(),
      ["dec16", "dec17"],
    );
  });

  it("keeps past Club holds when poll omits them, drops today/future misses", () => {
    const cached = [
      hold({ id: "past", dateKey: "2026-12-15", time: "19:00" }),
      hold({ id: "today", dateKey: "2026-12-16", time: "12:00" }),
      hold({ id: "future", dateKey: "2026-12-20", time: "18:00" }),
      hold({
        id: "keep-update",
        dateKey: "2026-12-18",
        time: "17:00",
        guestName: "옛이름",
      }),
    ];
    const fetched = [
      hold({
        id: "keep-update",
        dateKey: "2026-12-18",
        time: "18:30",
        guestName: "새이름",
        guestCount: 4,
      }),
      hold({ id: "new", dateKey: "2026-12-19", time: "20:00" }),
    ];
    const merged = mergeCachedRsvClubHolds({
      cached,
      fetched,
      fromDateKey: "2026-12-01",
      toDateKey: "2027-04-01",
      todayKey: "2026-12-16",
      spaceId: "s1",
      spaceName: "한옥",
    });
    const ids = merged.map((row) => row.id).sort();
    assert.deepEqual(ids, ["keep-update", "new", "past"]);
    const updated = merged.find((row) => row.id === "keep-update");
    assert.equal(updated?.time, "18:30");
    assert.equal(updated?.guestName, "새이름");
    assert.equal(updated?.guestCount, 4);
    assert.equal(
      filterRsvClubHoldsByDateRange(merged, "2026-12-15", "2026-12-15").length,
      1,
    );
  });

  it("prunes cached holds before fromDateKey", () => {
    const merged = mergeCachedRsvClubHolds({
      cached: [
        hold({ id: "nov", dateKey: "2026-11-30" }),
        hold({ id: "dec", dateKey: "2026-12-10" }),
      ],
      fetched: [],
      fromDateKey: "2026-12-01",
      toDateKey: "2027-04-01",
      todayKey: "2026-12-16",
      spaceId: "s1",
      spaceName: "한옥",
    });
    assert.deepEqual(
      merged.map((row) => row.id),
      ["dec"],
    );
  });
});
