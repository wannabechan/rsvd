import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  catchtableDaysAhead,
  catchtableLeadDaysEarlyBy,
  catchtableSlotBlockReasonLabel,
  catchtableStoreNamesMatch,
  extractCatchtableStoreName,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
  formatCatchtableGuestNickname,
  formatCatchtableLeadDayExceptionPrompt,
  formatCatchtableMemoDateLabel,
  formatCatchtableMemoText,
  formatCatchtableSlotBlockedText,
  formatCatchtableStoreMismatchBody,
  isCatchtableAdminNickname,
  isCatchtableCancelCompleted,
  isCatchtableRegisteredReservation,
  isCatchtableDraftComplete,
  mergeCatchtableDrafts,
  parseCatchtableMessage,
  parseCatchtableTimeToHHmm,
  stripCatchtableNicknameSuffix,
  type CatchtableReservationDraft,
} from "./catchtable-message.ts";

const CREATE_SAMPLE = `[예약 접수 안내]

엘쁠라또 담당자님 안녕하세요,
새로운 예약이 접수되었습니다.

[예약 정보]
* 날짜 : 2026년 12월 24일(목)
* 시간 : 오후 6:30
* 인원 : 2
* 테이블 타입 : 홀 중앙석 (4)
* 예약금 : 100000원 (결제 완료)

[고객 정보]
* 이름 : 최서희(신규)
* 연락처 : 01033237679


상세 예약 내역은 캐치테이블 매장용 앱의 [온라인 접수내역] 에서 확인할 수 있습니다.
감사합니다.`;

const CANCEL_SAMPLE = `[예약 취소 안내]

엘쁠라또 담당자님 안녕하세요,
고객의 요청으로 예약이 취소되었습니다.
취소 내역을 확인해 주세요.

[예약 정보]
* 날짜 : 2026년 12월 24일(목)
* 시간 : 오후 6:30
* 인원 : 2
* 테이블 타입 : 홀 중앙석 (4)
* 요청사항 : 자리는 최대한 예쁜 자리로 부탁드려요:)
음주관련해서 문의 남겨요.
음주가 어려운경우 어떻게 하면 될까요?
* 예약금 : 100000원
(환불금액 : 100000원, 취소수수료 : 0원)

[고객 정보]
* 이름 : 김재혁(신규, 알러지)
* 연락처 : 01076540997


상세 예약 내역은 캐치테이블 매장용 앱의 [온라인 접수내역] 에서 확인할 수 있습니다.
감사합니다.`;

describe("catchtable-message parse", () => {
  it("parses create notices with high confidence", () => {
    const result = parseCatchtableMessage(CREATE_SAMPLE);
    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal(result.confidence, "high");
    assert.equal(result.draft.kind, "create");
    assert.equal(result.draft.dateKey, "2026-12-24");
    assert.equal(result.draft.time, "18:30");
    assert.equal(result.draft.partySize, 2);
    assert.equal(result.draft.guestName, "최서희");
    assert.equal(result.draft.guestNameTags, "신규");
    assert.equal(result.draft.contactPhone, "01033237679");
    assert.equal(result.draft.tableType, "홀 중앙석 (4)");
    assert.equal(result.draft.deposit, "100000원 (결제 완료)");
    assert.equal(extractCatchtableStoreName(CREATE_SAMPLE), "엘쁠라또");
  });

  it("ignores bullet characters when reading labeled fields", () => {
    for (const bullet of ["* ", "- ", "• ", ""]) {
      const variant = CREATE_SAMPLE.replaceAll("* ", bullet);
      const result = parseCatchtableMessage(variant);
      assert.equal(result.ok, true, `bullet=${JSON.stringify(bullet)}`);
      if (!result.ok) {
        continue;
      }
      assert.equal(result.confidence, "high");
      assert.equal(result.draft.dateKey, "2026-12-24");
      assert.equal(result.draft.time, "18:30");
      assert.equal(result.draft.guestName, "최서희");
      assert.equal(result.draft.contactPhone, "01033237679");
    }
  });

  it("parses cancel notices including multiline request notes", () => {
    const result = parseCatchtableMessage(CANCEL_SAMPLE);
    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal(result.draft.kind, "cancel");
    assert.equal(extractCatchtableStoreName(CANCEL_SAMPLE), "엘쁠라또");
    assert.equal(result.draft.guestName, "김재혁");
    assert.equal(result.draft.guestNameTags, "신규, 알러지");
    assert.equal(result.draft.contactPhone, "01076540997");
    assert.match(result.draft.requestNote, /예쁜 자리/);
    assert.match(result.draft.requestNote, /음주/);
  });

  it("rejects unrelated text", () => {
    const result = parseCatchtableMessage("안녕하세요 예약하고 싶어요");
    assert.equal(result.ok, false);
  });

  it("reads the greeting store name and matches the selected store", () => {
    assert.equal(extractCatchtableStoreName(CREATE_SAMPLE), "엘쁠라또");
    assert.equal(
      extractCatchtableStoreName("엘쁠 라또 담당자님 안녕하세요,"),
      "엘쁠 라또",
    );
    assert.equal(extractCatchtableStoreName("[예약 접수 안내]\n안녕하세요"), "");
    assert.equal(catchtableStoreNamesMatch("엘쁠라또", "엘쁠 라또"), true);
    assert.equal(catchtableStoreNamesMatch("엘쁠라또", "다른매장"), false);
    assert.equal(
      formatCatchtableStoreMismatchBody({
        selectedStoreName: "엘쁠라또",
        messageStoreName: "다른매장",
      }),
      "현재 선택 매장은 엘쁠라또, 캐치테이블 메세지의 예약 매장은 다른매장입니다. 확인 후 다시 진행해 주세요.",
    );
  });

  it("uses the updated Catchtable register disclaimer copy", () => {
    assert.equal(
      CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
      "본 신규 예약 건은 관리자의 요청으로 캐치테이블 메세지 분석을 통해 등록되었습니다. rsvd 에서 확인 가능합니다. 참고로 캐치테이블 플랫폼에서의 예약 현황 관리와는 무관합니다.",
    );
  });

  it("formats nickname suffix and memo bullets", () => {
    assert.equal(
      formatCatchtableGuestNickname("최서희"),
      "최서희 | 캐치테이블",
    );
    assert.equal(
      stripCatchtableNicknameSuffix("최서희 | 캐치테이블"),
      "최서희",
    );
    assert.equal(isCatchtableAdminNickname("최서희 | 캐치테이블"), true);
    assert.equal(isCatchtableAdminNickname("최서희"), false);
    assert.equal(
      isCatchtableRegisteredReservation({ catchtableRegistered: true }),
      true,
    );
    assert.equal(
      isCatchtableRegisteredReservation({
        thread: { catchtableRegistered: true },
      }),
      true,
    );
    assert.equal(isCatchtableRegisteredReservation({}), false);
    // Nickname alone must not count as Catchtable registration.
    assert.equal(
      isCatchtableRegisteredReservation({
        guestNickname: "최서희 | 캐치테이블",
      } as { catchtableRegistered?: boolean }),
      false,
    );
    assert.equal(
      isCatchtableCancelCompleted({
        ownerDecision: "approved",
        thread: { ownerDecision: "approved" },
      }),
      false,
    );
    assert.equal(
      isCatchtableCancelCompleted({
        ownerDecision: null,
        thread: { ownerDecision: null },
      }),
      true,
    );
    const memo = formatCatchtableMemoText(
      {
        kind: "create",
        dateKey: "2026-12-24",
        time: "18:30",
        partySize: 2,
        guestName: "최서희",
        guestNameTags: "신규",
        contactPhone: "01033237679",
        tableType: "홀",
        deposit: "100000원",
        requestNote: "창가",
      },
      "너울",
    );
    assert.equal(
      memo.split("\n")[1],
      "• 너울 12/24 건",
    );
    assert.match(memo, /고객 태그: 신규/);
    assert.match(memo, /테이블: 홀/);
    assert.equal(formatCatchtableMemoDateLabel("2026-03-05"), "03/05");
  });

  it("parses am/pm times", () => {
    assert.equal(parseCatchtableTimeToHHmm("오후 6:30"), "18:30");
    assert.equal(parseCatchtableTimeToHHmm("오전 11:05"), "11:05");
    assert.equal(parseCatchtableTimeToHHmm("오전 12:15"), "00:15");
    assert.equal(parseCatchtableTimeToHHmm("오후 12:00"), "12:00");
  });

  it("merges incomplete rule drafts with AI fills", () => {
    const rule: CatchtableReservationDraft = {
      kind: "create",
      dateKey: "2026-12-24",
      time: "",
      partySize: 2,
      guestName: "최서희",
      guestNameTags: "신규",
      contactPhone: "01033237679",
      tableType: "",
      deposit: "",
      requestNote: "",
    };
    const ai: CatchtableReservationDraft = {
      ...rule,
      time: "18:30",
      tableType: "홀",
    };
    const merged = mergeCatchtableDrafts(rule, ai);
    assert.equal(merged.time, "18:30");
    assert.equal(merged.tableType, "홀");
    assert.equal(isCatchtableDraftComplete(merged), true);
    assert.equal(
      formatCatchtableSlotBlockedText(catchtableSlotBlockReasonLabel("sold_out")),
      "해당 시간 마감의 이유로 예약 진행이 불가합니다.",
    );
    assert.equal(
      formatCatchtableSlotBlockedText(
        catchtableSlotBlockReasonLabel("lead_days"),
      ),
      "예약 여유일 부족의 이유로 예약 진행이 불가합니다.",
    );
    assert.equal(catchtableDaysAhead("2026-12-17", "2026-12-16"), 1);
    assert.equal(catchtableLeadDaysEarlyBy(5, "2026-12-17", "2026-12-16"), 4);
    assert.equal(catchtableLeadDaysEarlyBy(3, "2026-12-19", "2026-12-16"), null);
    assert.match(
      formatCatchtableLeadDayExceptionPrompt({
        spaceName: "엘쁠라또",
        earlyByDays: 4,
      }),
      /엘쁠라또의 예약 여유일 정책보다 4일 빠른/,
    );
  });
});
