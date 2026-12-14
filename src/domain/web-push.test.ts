import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildProfitPaymentRequestPushPayload } from "./web-push.ts";

describe("buildProfitPaymentRequestPushPayload", () => {
  it("uses store-name title and staff detail body", () => {
    const payload = buildProfitPaymentRequestPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김스태프",
      account: "식자재",
      amountLabel: "12,000",
      url: "/profile/profit",
      tag: "rsvd-profit-pay-s1",
      badgeCount: 3,
    });
    assert.equal(payload.title, "테스트매장 결제 요청");
    assert.equal(payload.body, "김스태프님이 식자재 12,000원 결제요청");
    assert.equal(payload.url, "/profile/profit");
    assert.equal(payload.badgeCount, 3);
  });
});
