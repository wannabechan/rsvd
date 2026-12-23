import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT_LEGACY,
} from "./catchtable-message.ts";
import {
  findCatchtableRegisterMemoForCancel,
  formatGuestMemoCatchtableCancelledText,
  insertCatchtableMemoStoreDateLine,
  listCatchtableMemoCycles,
  planCatchtableMemoBackfill,
  resolveCatchtableMemoDateKeys,
  type GuestMemoEntry,
} from "./guest-memo.ts";

function memo(
  partial: Partial<GuestMemoEntry> & Pick<GuestMemoEntry, "id" | "text">,
): GuestMemoEntry {
  return {
    spaceId: "space-1",
    guestEmail: "admin-guest:kim:01012345678",
    authorEmail: "owner@example.com",
    authorNickname: "rsvd.",
    createdAt: "2026-12-20T01:00:00.000Z",
    editedAt: null,
    deletedAt: null,
    ...partial,
  };
}

describe("guest-memo Catchtable cancel mark", () => {
  it("formats the cancel footer from an Asia/Seoul date key", () => {
    assert.equal(
      formatGuestMemoCatchtableCancelledText("2026-12-20"),
      "12월 20일 취소 처리됨",
    );
    assert.equal(
      formatGuestMemoCatchtableCancelledText("2026-03-05"),
      "03월 05일 취소 처리됨",
    );
    assert.equal(formatGuestMemoCatchtableCancelledText("12/20"), "");
  });

  it("matches the Catchtable memo for the cancelled slot", () => {
    const older = memo({
      id: "gm-old",
      text: "[캐치테이블 예약 메모]\n• 테이블: 홀",
      catchtableDateKey: "2026-12-24",
      catchtableTime: "18:30",
      catchtableCancelledOn: "2026-12-21",
    });
    const current = memo({
      id: "gm-current",
      text: "[캐치테이블 예약 메모]\n• 요청사항: 창가",
      catchtableDateKey: "2026-12-29",
      catchtableTime: "17:30",
    });
    const otherSlot = memo({
      id: "gm-other",
      text: "[캐치테이블 예약 메모]\n• 예약금: 100000원",
      catchtableDateKey: "2026-12-29",
      catchtableTime: "19:00",
    });
    const found = findCatchtableRegisterMemoForCancel(
      [older, current, otherSlot],
      { spaceId: "space-1", dateKey: "2026-12-29", time: "17:30" },
    );
    assert.equal(found?.id, "gm-current");
  });

  it("falls back to the latest unmarked legacy Catchtable memo", () => {
    const legacy = memo({
      id: "gm-legacy",
      text: "[캐치테이블 예약 메모]\n• (부가 정보 없음)",
    });
    const manual = memo({
      id: "gm-manual",
      authorNickname: "사장님",
      text: "알레르기 있음",
    });
    const found = findCatchtableRegisterMemoForCancel([legacy, manual], {
      spaceId: "space-1",
      dateKey: "2026-12-29",
      time: "17:30",
    });
    assert.equal(found?.id, "gm-legacy");
  });

  it("reconstructs cancelled and completed Catchtable cycles from chat rows", () => {
    const cycles = listCatchtableMemoCycles([
      {
        id: "confirm-1",
        createdAt: "2026-12-20T01:00:00.000Z",
        showReservationConfirmedSummary: true,
        reservationSummary: {
          dateKey: "2026-12-24",
          time: "18:30",
          nickname: "최서희 | 캐치테이블",
        },
      },
      {
        id: "catchtable-register-disclaimer-1",
        text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-20T01:00:01.000Z",
      },
      {
        id: "guest-cancel-done-1",
        createdAt: "2026-12-21T02:00:00.000Z",
      },
      {
        id: "catchtable-cancel-disclaimer-1",
        text: CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-21T02:00:01.000Z",
      },
      {
        id: "confirm-2",
        createdAt: "2026-12-22T01:00:00.000Z",
        showReservationConfirmedSummary: true,
        reservationSummary: {
          dateKey: "2026-12-29",
          time: "17:30",
          nickname: "최서희 | 캐치테이블",
        },
      },
      {
        id: "catchtable-register-disclaimer-2",
        text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-22T01:00:01.000Z",
      },
    ]);
    assert.equal(cycles.length, 2);
    assert.equal(cycles[0]?.cancelledAt, "2026-12-21T02:00:01.000Z");
    assert.equal(cycles[1]?.cancelledAt, null);
    assert.equal(cycles[1]?.dateKey, "2026-12-29");
  });

  it("keeps archived Catchtable confirm cards as earlier cycles", () => {
    const cycles = listCatchtableMemoCycles([
      {
        id: "reservation-confirmed-1",
        createdAt: "2026-12-20T01:00:00.000Z",
        reservationSummary: {
          dateKey: "2026-12-24",
          time: "18:30",
          nickname: "최서희 | 캐치테이블",
        },
      },
      {
        id: "catchtable-register-disclaimer-1",
        text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-20T01:00:01.000Z",
      },
      {
        id: "catchtable-cancel-disclaimer-1",
        text: CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-21T02:00:01.000Z",
      },
      {
        id: "reservation-confirmed-2",
        createdAt: "2026-12-22T01:00:00.000Z",
        showReservationConfirmedSummary: true,
        reservationSummary: {
          dateKey: "2026-12-29",
          time: "17:30",
          nickname: "최서희 | 캐치테이블",
        },
      },
      {
        id: "catchtable-register-disclaimer-2",
        text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
        createdAt: "2026-12-22T01:00:01.000Z",
      },
    ]);
    assert.equal(cycles.length, 2);
    assert.equal(cycles[0]?.dateKey, "2026-12-24");
    assert.equal(cycles[0]?.time, "18:30");
    assert.equal(cycles[0]?.cancelledAt, "2026-12-21T02:00:01.000Z");
    assert.equal(cycles[1]?.cancelledAt, null);
  });

  it("still treats the previous register disclaimer copy as a Catchtable cycle", () => {
    const cycles = listCatchtableMemoCycles([
      {
        id: "sys-legacy-register",
        text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT_LEGACY,
        createdAt: "2026-12-20T01:00:01.000Z",
      },
    ]);
    assert.equal(cycles.length, 1);
    assert.equal(cycles[0]?.cancelledAt, null);
  });

  it("marks only the cancelled cycle memo and leaves a later live memo open", () => {
    const cancelledMemo = memo({
      id: "gm-cancelled",
      text: "[캐치테이블 예약 메모]\n• 테이블: 홀",
      createdAt: "2026-12-20T01:00:02.000Z",
    });
    const liveMemo = memo({
      id: "gm-live",
      text: "[캐치테이블 예약 메모]\n• 요청사항: 창가",
      createdAt: "2026-12-22T01:00:02.000Z",
    });
    const patches = planCatchtableMemoBackfill(
      [cancelledMemo, liveMemo],
      [
        {
          registeredAt: "2026-12-20T01:00:01.000Z",
          dateKey: "2026-12-24",
          time: "18:30",
          cancelledAt: "2026-12-21T02:00:01.000Z",
        },
        {
          registeredAt: "2026-12-22T01:00:01.000Z",
          dateKey: "2026-12-29",
          time: "17:30",
          cancelledAt: null,
        },
      ],
    );
    assert.deepEqual(patches, [
      {
        memoId: "gm-cancelled",
        catchtableDateKey: "2026-12-24",
        catchtableTime: "18:30",
        catchtableCancelledOn: "2026-12-21",
      },
      {
        memoId: "gm-live",
        catchtableDateKey: "2026-12-29",
        catchtableTime: "17:30",
      },
    ]);
  });

  it("inserts the store and reservation-date bullet under the Catchtable header", () => {
    assert.equal(
      insertCatchtableMemoStoreDateLine(
        "[캐치테이블 예약 메모]\n• 고객 태그: 신규\n• 테이블: 홀 중앙석 (4)",
        "너울",
        "2026-12-24",
      ),
      "[캐치테이블 예약 메모]\n• 너울 12/24 건\n• 고객 태그: 신규\n• 테이블: 홀 중앙석 (4)",
    );
    assert.equal(
      insertCatchtableMemoStoreDateLine(
        "[캐치테이블 예약 메모]\n• (부가 정보 없음)",
        "엘쁠라또",
        "2026-03-05",
      ),
      "[캐치테이블 예약 메모]\n• 엘쁠라또 03/05 건",
    );
    assert.equal(
      insertCatchtableMemoStoreDateLine(
        "[캐치테이블 예약 메모]\n• 너울 12월 24일 건\n• 고객 태그: 신규",
        "너울",
        "2026-12-24",
      ),
      "[캐치테이블 예약 메모]\n• 너울 12/24 건\n• 고객 태그: 신규",
    );
    assert.equal(
      insertCatchtableMemoStoreDateLine(
        "[캐치테이블 예약 메모]\n• 너울 12/24 건\n• 고객 태그: 신규",
        "너울",
        "2026-12-24",
      ),
      null,
    );
  });

  it("resolves memo reservation dates from stamps first, then chat cycles", () => {
    const stamped = memo({
      id: "gm-stamped",
      text: "[캐치테이블 예약 메모]\n• 고객 태그: 신규",
      createdAt: "2026-12-20T01:00:02.000Z",
      catchtableDateKey: "2026-12-24",
    });
    const legacy = memo({
      id: "gm-legacy",
      text: "[캐치테이블 예약 메모]\n• 요청사항: 창가",
      createdAt: "2026-12-22T01:00:02.000Z",
    });
    const dates = resolveCatchtableMemoDateKeys(
      [stamped, legacy],
      [
        {
          registeredAt: "2026-12-20T01:00:01.000Z",
          dateKey: "2026-12-24",
          time: "18:30",
          cancelledAt: null,
        },
        {
          registeredAt: "2026-12-22T01:00:01.000Z",
          dateKey: "2026-12-29",
          time: "17:30",
          cancelledAt: null,
        },
      ],
    );
    assert.equal(dates.get("gm-stamped"), "2026-12-24");
    assert.equal(dates.get("gm-legacy"), "2026-12-29");
  });
});
