import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldSendReservationDayReminderSms } from "./reservation-sms.ts";

describe("shouldSendReservationDayReminderSms", () => {
  it("skips Catchtable-analyze bookings and keeps other approved visits", () => {
    assert.equal(
      shouldSendReservationDayReminderSms({ catchtableRegistered: true }),
      false,
    );
    assert.equal(shouldSendReservationDayReminderSms({}), true);
    assert.equal(
      shouldSendReservationDayReminderSms({ catchtableRegistered: false }),
      true,
    );
  });
});
