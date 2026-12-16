import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEmptySpaceBooking,
  occupancyKey,
} from "./reservation-availability.ts";
import { evaluateCatchtableCreateGate } from "./catchtable-slot.ts";
import type { CatchtableReservationDraft } from "./catchtable-message.ts";

const draft: CatchtableReservationDraft = {
  kind: "create",
  dateKey: "2026-12-17",
  time: "18:00",
  partySize: 2,
  guestName: "최윤지",
  guestNameTags: "신규",
  contactPhone: "01059003654",
  tableType: "",
  deposit: "",
  requestNote: "",
};

function booking(bufferDays: number) {
  const base = createEmptySpaceBooking();
  return {
    ...base,
    bookingBufferDays: bufferDays,
    maxBookingDays: 30,
    weeklyHours: {
      ...base.weeklyHours,
      thu: {
        slots: [
          {
            id: "d",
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

describe("catchtable lead-day exception gate", () => {
  const now = new Date("2026-12-16T12:00:00+09:00");

  it("soft-blocks typed Club lead_days after capacity pass", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(0),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: {
          reason: "lead_days",
          policyDays: 5,
        },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "lead_days");
    assert.ok(result.leadDayException);
    assert.equal(result.leadDayException?.earlyByDays, 4);
    assert.equal(result.leadDayException?.source, "club");
    assert.match(result.leadDayException!.prompt, /4일 빠른/);
  });

  it("hard-fails Club sold_out even inside lead window", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(0),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: { reason: "sold_out" },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
    });
    assert.equal(result.reason, "sold_out");
    assert.equal(result.leadDayException, null);
  });

  it("hard-fails unknown-style closure as sold_out (no typed lead)", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(0),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: { reason: "sold_out" },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: null,
      now,
    });
    assert.equal(result.reason, "sold_out");
    assert.equal(result.leadDayException, null);
  });

  it("picks stricter policy days when both RSVD and Club lead apply", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(3),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: {
          reason: "lead_days",
          policyDays: 5,
        },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
    });
    assert.equal(result.leadDayException?.policyDays, 5);
    assert.equal(result.leadDayException?.earlyByDays, 4);
    assert.equal(result.leadDayException?.source, "club");
  });

  it("allows create when ignoreLeadDays skips lead closure only", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(3),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: {
          reason: "lead_days",
          policyDays: 5,
        },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
      ignoreLeadDays: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.leadDayException, null);
  });

  it("still hard-fails sold_out when ignoreLeadDays", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(3),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: { reason: "sold_out" },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
      ignoreLeadDays: true,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "sold_out");
  });

  it("soft-blocks RSVD buffer alone without Club closure", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(3),
      occupancy: {},
      closures: {},
      spaceName: "엘쁠라또",
      clubLeadDays: 0,
      now,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "lead_days");
    assert.equal(result.leadDayException?.source, "rsvd");
    assert.equal(result.leadDayException?.earlyByDays, 2);
  });

  it("uses slot-extra policyDays from Club lead closure for n", () => {
    const result = evaluateCatchtableCreateGate({
      draft,
      booking: booking(0),
      occupancy: {},
      closures: {
        [occupancyKey("2026-12-17", "18:00")]: {
          reason: "lead_days",
          policyDays: 7,
        },
      },
      spaceName: "엘쁠라또",
      clubLeadDays: 5,
      now,
    });
    assert.equal(result.leadDayException?.policyDays, 7);
    assert.equal(result.leadDayException?.earlyByDays, 6);
  });
});
