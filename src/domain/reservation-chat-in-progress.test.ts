import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reservationChatInProgressLabel } from "./reservation-chat-in-progress.ts";

describe("reservationChatInProgressLabel", () => {
  it("falls back to generic names", () => {
    assert.equal(reservationChatInProgressLabel("", ""), "회원 → 매장");
  });

  it("joins nickname and store", () => {
    assert.equal(
      reservationChatInProgressLabel(" 민지 ", " 한옥 "),
      "민지 → 한옥",
    );
  });
});
