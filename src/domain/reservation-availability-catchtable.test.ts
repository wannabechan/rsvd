import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bookingWindowRange,
  classifyBookableStartBlock,
  createEmptySpaceBooking,
  occupancyKey,
  toDateKey,
  toSeoulDateKey,
  type SpaceBookingRules,
} from "./reservation-availability.ts";

function rulesWithBuffer(bufferDays: number): SpaceBookingRules {
  const base = createEmptySpaceBooking();
  return {
    ...base,
    bookingBufferDays: bufferDays,
    maxBookingDays: 30,
    weeklyHours: {
      ...base.weeklyHours,
      thu: {
        ...base.weeklyHours.thu,
        slots: [
          {
            id: "dinner",
            start: "17:00",
            end: "21:00",
            intervalMinutes: 30,
            maxReservations: 4,
            extraBufferDays: 0,
          },
        ],
      },
    },
  };
}

describe("classifyBookableStartBlock for Catchtable", () => {
  it("flags RSVD bookingBufferDays as outside_window", () => {
    // 2026-12-16 Wed → buffer 3 → first bookable is 2026-12-19
    const now = new Date("2026-12-16T12:00:00+09:00");
    const kind = classifyBookableStartBlock(
      rulesWithBuffer(3),
      "2026-12-17",
      "18:00",
      {},
      {},
      now,
    );
    assert.equal(kind, "outside_window");
  });

  it("flags Club external closure separately from capacity", () => {
    const now = new Date("2026-12-10T12:00:00+09:00");
    const closures = {
      [occupancyKey("2026-12-17", "18:00")]: { reason: "sold_out" as const },
    };
    const closed = classifyBookableStartBlock(
      rulesWithBuffer(0),
      "2026-12-17",
      "18:00",
      {},
      closures,
      now,
    );
    assert.equal(closed, "external_closure");

    const capacity = classifyBookableStartBlock(
      rulesWithBuffer(0),
      "2026-12-17",
      "18:00",
      {
        [occupancyKey("2026-12-17", "17:00")]: 2,
        [occupancyKey("2026-12-17", "17:30")]: 1,
        [occupancyKey("2026-12-17", "18:00")]: 1,
      },
      {},
      now,
    );
    assert.equal(capacity, "capacity");
  });

  it("allows an in-window open slot", () => {
    const now = new Date("2026-12-10T12:00:00+09:00");
    const kind = classifyBookableStartBlock(
      rulesWithBuffer(0),
      "2026-12-17",
      "18:00",
      {},
      {},
      now,
    );
    assert.equal(kind, null);
  });

  it("bookingWindowRange uses Seoul calendar day on UTC mornings", () => {
    // 2026-12-17 01:30 KST == 2026-12-16 16:30 UTC — local UTC "today" is still 16th.
    const utcMorning = new Date("2026-12-16T16:30:00.000Z");
    assert.equal(toSeoulDateKey(utcMorning), "2026-12-17");
    const { start, end } = bookingWindowRange(rulesWithBuffer(0), utcMorning);
    assert.equal(toDateKey(start), "2026-12-17");
    assert.equal(toDateKey(end), "2027-01-16");
  });
});
