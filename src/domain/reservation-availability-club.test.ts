import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildClubSlotClosures,
  createEmptySpaceBooking,
  dayAvailability,
  listBookableTimeGroups,
  occupancyKey,
} from "./reservation-availability.ts";

function openDay(start = "18:00", end = "20:00") {
  return {
    slots: [
      {
        id: "slot-1",
        start,
        end,
        intervalMinutes: 30,
        maxReservations: 1,
        extraBufferDays: 0,
      },
    ],
  };
}

describe("RSV Club slot closures", () => {
  it("prefers typed lead_days from blockedByDate", () => {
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
    const closures = buildClubSlotClosures(
      rules,
      { [dateKey]: [] },
      dateKey,
      dateKey,
      {
        [dateKey]: {
          "18:00": { reason: "lead_days", policyDays: 5 },
          "18:30": { reason: "sold_out" },
        },
      },
    );
    assert.deepEqual(closures[occupancyKey(dateKey, "18:00")], {
      reason: "lead_days",
      policyDays: 5,
    });
    assert.deepEqual(closures[occupancyKey(dateKey, "18:30")], {
      reason: "sold_out",
    });
  });

  it("closes RSVD starts missing from Club availability", () => {
    const rules = {
      ...createEmptySpaceBooking(),
      bookingBufferDays: 0,
      maxBookingDays: 7,
      weeklyHours: {
        ...createEmptySpaceBooking().weeklyHours,
        mon: openDay(),
      },
    };
    // Fixed Monday for predictable weekday.
    const dateKey = "2026-12-14"; // Monday
    const closures = buildClubSlotClosures(
      rules,
      { [dateKey]: ["18:00"] },
      dateKey,
      dateKey,
    );
    assert.equal(closures[occupancyKey(dateKey, "18:00")], undefined);
    assert.deepEqual(closures[occupancyKey(dateKey, "18:30")], {
      reason: "sold_out",
    });
    assert.deepEqual(closures[occupancyKey(dateKey, "19:00")], {
      reason: "sold_out",
    });
    assert.deepEqual(closures[occupancyKey(dateKey, "19:30")], {
      reason: "sold_out",
    });

    const groups = listBookableTimeGroups(rules, dateKey, {}, closures);
    const times = groups.flatMap((group) => group.times);
    assert.equal(times.find((row) => row.time === "18:00")?.soldOut, false);
    assert.equal(times.find((row) => row.time === "18:30")?.soldOut, true);

    const today = new Date(2026, 11, 14);
    assert.equal(
      dayAvailability(rules, dateKey, today, {}, closures),
      "available",
    );
    assert.equal(
      dayAvailability(rules, dateKey, today, {}, buildClubSlotClosures(
        rules,
        { [dateKey]: [] },
        dateKey,
        dateKey,
      )),
      "soldOut",
    );
  });
});
