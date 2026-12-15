import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampRsvClubHoldsDateRange,
  clubHoldGuestEmail,
  isClubHoldGuestEmail,
  mergeOwnerDayReservationsWithClubHolds,
  mergeOwnerTeamCountsWithClubHolds,
  parseRsvClubNativeHolds,
  RSV_CLUB_HOLDS_MAX_RANGE_DAYS,
} from "./rsvclub-holds.ts";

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

  it("merges day modal rows sorted by time", () => {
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
      ],
      [
        {
          id: "c1",
          spaceId: "s1",
          spaceName: "한옥",
          dateKey: "2026-12-20",
          time: "18:00",
          guestCount: 3,
          guestName: "Club손님",
          guestPhone: "01012345678",
        },
      ],
      "2026-12-20",
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.time, "18:00");
    assert.equal(rows[0]?.guestNickname, "Club손님");
    assert.equal(isClubHoldGuestEmail(rows[0]!.guestEmail), true);
    assert.equal(clubHoldGuestEmail("c1"), "club-hold:c1");
  });
});
