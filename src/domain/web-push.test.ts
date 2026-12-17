import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProfitPaymentRequestBulkPushPayload,
  buildProfitPaymentRequestPushPayload,
} from "./web-push.ts";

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

describe("buildProfitPaymentRequestBulkPushPayload", () => {
  it("summarizes unpaid bulk count and total", () => {
    const payload = buildProfitPaymentRequestBulkPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김책임",
      unpaidCount: 3,
      totalAmountLabel: "45,000",
      url: "/profile/profit",
      tag: "rsvd-profit-pay-bulk-s1",
      badgeCount: 2,
    });
    assert.equal(payload.title, "테스트매장 결제 요청");
    assert.equal(
      payload.body,
      "김책임님이 결제요청 3건 (합계 45,000원) 등록",
    );
  });
});
