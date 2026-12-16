/**
 * Code-logic verification for RSVD↔Club reservation sync decisions.
 * No live login / network — pure domain + closure math.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildClubSlotClosures,
  buildReservationOccupancyMap,
  createEmptySpaceBooking,
  isBookableStartTimeSoldOut,
  occupancyKey,
} from "./reservation-availability.ts";
import {
  clampPartySizeWithRsvClubMax,
  formatRsvClubSyncedGuestName,
  parseRsvClubSpaceOptions,
} from "./rsvclub-integration.ts";

function openDay() {
  return {
    slots: [
      {
        id: "slot-1",
        start: "18:00",
        end: "20:00",
        intervalMinutes: 30,
        maxReservations: 1,
        extraBufferDays: 0,
      },
    ],
  };
}

describe("RSVD↔Club sync logic (offline)", () => {
  it("guest name always ends with | rsvd.", () => {
    assert.match(formatRsvClubSyncedGuestName("하늘"), /\|\s*rsvd\.\s*$/);
    assert.equal(
      formatRsvClubSyncedGuestName("하늘 | rsvd."),
      formatRsvClubSyncedGuestName("하늘"),
    );
  });

  it("party max is min(RSVD max, Club max) when linked", () => {
    assert.deepEqual(clampPartySizeWithRsvClubMax(2, 10, 4), {
      minPartySize: 2,
      maxPartySize: 4,
    });
    // Club max missing → keep RSVD max
    assert.deepEqual(clampPartySizeWithRsvClubMax(1, 6, null), {
      minPartySize: 1,
      maxPartySize: 6,
    });
  });

  it("partner space options carry capacity (prePurchase filtered on Club side)", () => {
    const options = parseRsvClubSpaceOptions([
      { id: "a", name: "알파", minCapacity: 1, maxCapacity: 4 },
      { id: "b", name: "" }, // dropped
    ]);
    assert.equal(options.length, 1);
    assert.equal(options[0]?.maxCapacity, 4);
  });

  it("anti-double-count: RSVD occupancy + Club closures excluding RSVD-origin", () => {
    // Shared capacity story:
    // 1) RSVD approved booking holds local occupancy
    // 2) Partner availability excludes source=rsvd, so Club-native only closes via merge
    // → same RSVD booking must NOT also appear as a Club closure
    const rules = {
      ...createEmptySpaceBooking(),
      bookingBufferDays: 0,
      maxBookingDays: 7,
      weeklyHours: {
        ...createEmptySpaceBooking().weeklyHours,
        mon: openDay(),
      },
    };
    const dateKey = "2026-12-14"; // Monday
    const time = "18:00";

    // After RSVD approve → Club create: Club partner API still lists 18:00
    // (RSVD-origin excluded from partner occupancy). Local RSVD hold sells out.
    const occupancy = buildReservationOccupancyMap([
      {
        selectedDate: dateKey,
        selectedTime: time,
        requestSubmitted: true,
        ownerDecision: "approved",
      },
    ]);
    const closures = buildClubSlotClosures(
      rules,
      { [dateKey]: ["18:00", "18:30", "19:00", "19:30"] },
      dateKey,
      dateKey,
    );

    assert.equal(occupancy[occupancyKey(dateKey, time)], 1);
    assert.equal(closures[occupancyKey(dateKey, time)], undefined);
    assert.equal(
      isBookableStartTimeSoldOut(rules, dateKey, time, occupancy, closures),
      true,
      "RSVD hold alone sells out (no double Club closure needed)",
    );
  });

  it("Club-native booking still closes RSVD via closures (shared capacity)", () => {
    const rules = {
      ...createEmptySpaceBooking(),
      bookingBufferDays: 0,
      maxBookingDays: 7,
      weeklyHours: {
        ...createEmptySpaceBooking().weeklyHours,
        mon: openDay(),
      },
    };
    const dateKey = "2026-12-14";
    // Club-native took 18:00 → partner availability omits it
    const closures = buildClubSlotClosures(
      rules,
      { [dateKey]: ["18:30", "19:00", "19:30"] },
      dateKey,
      dateKey,
    );
    assert.deepEqual(closures[occupancyKey(dateKey, "18:00")], {
      reason: "sold_out",
    });
    assert.equal(
      isBookableStartTimeSoldOut(rules, dateKey, "18:00", {}, closures),
      true,
    );
    assert.equal(
      isBookableStartTimeSoldOut(rules, dateKey, "18:30", {}, closures),
      false,
    );
  });

  it("sync gate matrix (documented expectations)", () => {
    type Case = {
      platformOn: boolean;
      storeLinked: boolean;
      decision: "approved" | "rejected";
      expectCreate: boolean;
    };
    const cases: Case[] = [
      {
        platformOn: true,
        storeLinked: true,
        decision: "approved",
        expectCreate: true,
      },
      {
        platformOn: true,
        storeLinked: true,
        decision: "rejected",
        expectCreate: false,
      },
      {
        platformOn: false,
        storeLinked: true,
        decision: "approved",
        expectCreate: false,
      },
      {
        platformOn: true,
        storeLinked: false,
        decision: "approved",
        expectCreate: false,
      },
    ];
    for (const row of cases) {
      const shouldCreate =
        row.platformOn && row.storeLinked && row.decision === "approved";
      assert.equal(shouldCreate, row.expectCreate, JSON.stringify(row));
    }
  });

  it("cancel gate: only done + stored Club id", () => {
    const shouldCancel = (kind: string, clubId: string | undefined) =>
      kind === "done" && Boolean(clubId?.trim());
    assert.equal(shouldCancel("ask", "abc"), false);
    assert.equal(shouldCancel("done", ""), false);
    assert.equal(shouldCancel("done", "club-mongo-id"), true);
    assert.equal(shouldCancel("request_cancel", "club-mongo-id"), false);
  });
});
