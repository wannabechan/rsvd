import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GUEST_RESERVATION_CHAT_LIST_LIMIT,
  guestInboxIdsFromLiveRecords,
  takeGuestReservationChatListRecords,
} from "./guest-reservation-chat-list.ts";

describe("takeGuestReservationChatListRecords", () => {
  it("keeps the newest 100 chats by last activity", () => {
    const rows = Array.from({ length: 105 }, (_, index) => ({
      spaceId: `s${index}`,
      requestedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      thread: {
        lastActivityAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      },
    }));
    const taken = takeGuestReservationChatListRecords(rows);
    assert.equal(taken.length, GUEST_RESERVATION_CHAT_LIST_LIMIT);
    assert.equal(taken[0]?.spaceId, "s104");
    assert.equal(taken[99]?.spaceId, "s5");
  });

  it("refills the newest 100 after older live chats outrank dropped rows", () => {
    const live = Array.from({ length: 104 }, (_, index) => ({
      id: `s${index}:guest@example.com`,
      spaceId: `s${index}`,
      requestedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      thread: {
        lastActivityAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      },
    }));
    const ids = guestInboxIdsFromLiveRecords(live);
    assert.equal(ids.length, GUEST_RESERVATION_CHAT_LIST_LIMIT);
    assert.equal(ids[0], "s103:guest@example.com");
    assert.equal(ids[99], "s4:guest@example.com");
  });
});
