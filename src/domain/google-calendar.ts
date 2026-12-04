/**
 * 구글캘린더 연동 — product copy, eligibility and event shape.
 * Keep free of React/Next/DOM and of server-only APIs so a native shell can
 * reuse it.
 *
 * Model: the owner shares one Google calendar with the rsvd service account
 * (“일정 변경 권한”) and pastes its Calendar ID. Approved reservations become
 * events there; a cancelled reservation removes its event.
 */

export const GOOGLE_CALENDAR_TITLE = "구글캘린더 연동";
export const GOOGLE_CALENDAR_PLACEHOLDER =
  "예약 일정을 구글 캘린더에서 바로 확인하세요";
export const GOOGLE_CALENDAR_GUIDE_LABEL = "캘린더 연동 방법";
export const GOOGLE_CALENDAR_GUIDE_TITLE = "구글 캘린더 연동";
export const GOOGLE_CALENDAR_INVALID_MESSAGE = "틀린 캘린더 값입니다.";
export const GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE =
  "구글 캘린더 연동을 일시적으로 사용할 수 없습니다.";

/** Calendar events are fixed-length: reservations carry no end time. */
export const GOOGLE_CALENDAR_EVENT_MINUTES = 60;

const CALENDAR_ID_MAX = 254;
/** Calendar IDs are email-shaped (primary = gmail, others = …@group.calendar.google.com). */
const CALENDAR_ID_SHAPE = /^[^\s@]+@[^\s@]+$/;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Only @gmail.com owner accounts with the owner page open see the feature. */
export function isGoogleCalendarEligible(input: {
  email: string | null | undefined;
  ownerVerified: boolean | null | undefined;
}): boolean {
  const email = (input.email ?? "").trim().toLowerCase();
  return Boolean(input.ownerVerified) && email.endsWith("@gmail.com");
}

/** Trim + lowercase (calendar IDs are case-insensitive). Null when it cannot be an ID. */
export function normalizeGoogleCalendarId(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const value = raw.trim().toLowerCase();
  if (!value || value.length > CALENDAR_ID_MAX) {
    return null;
  }
  return CALENDAR_ID_SHAPE.test(value) ? value : null;
}

/** `[rsvd.예약 - 매장명] 예약자 닉네임 (n명)` */
export function googleCalendarEventTitle(input: {
  spaceName: string;
  nickname: string;
  partySize: number | null | undefined;
}): string {
  const space = input.spaceName.trim() || "매장";
  const nickname = input.nickname.trim() || "회원";
  const party = Math.floor(Number(input.partySize) || 0);
  return party > 0
    ? `[rsvd.예약 - ${space}] ${nickname} (${party}명)`
    : `[rsvd.예약 - ${space}] ${nickname}`;
}

function formatKstDateTime(ms: number): string {
  // Shift to KST then read UTC fields so no host timezone is involved.
  return `${new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 19)}+09:00`;
}

/** Start/end (KST, ISO with offset) for a `yyyy-mm-dd` + `HH:mm` slot. */
export function googleCalendarEventTimes(
  dateKey: string,
  time: string,
): { start: string; end: string; startsAtMs: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
    return null;
  }
  if (!/^\d{2}:\d{2}$/.test(time.trim())) {
    return null;
  }
  const startsAtMs = Date.parse(`${dateKey.trim()}T${time.trim()}:00+09:00`);
  if (Number.isNaN(startsAtMs)) {
    return null;
  }
  const endMs = startsAtMs + GOOGLE_CALENDAR_EVENT_MINUTES * 60 * 1000;
  return {
    start: formatKstDateTime(startsAtMs),
    end: formatKstDateTime(endMs),
    startsAtMs,
  };
}

/** Step-by-step help shown in the “캘린더 연동 방법” modal. */
export const GOOGLE_CALENDAR_GUIDE_STEPS: readonly {
  title: string;
  body: string;
}[] = [
  {
    title: "PC에서 구글 캘린더 열기",
    body: "컴퓨터(또는 휴대폰 브라우저의 ‘데스크톱 사이트’)에서 calendar.google.com에 접속해 사장님 gmail 계정으로 로그인합니다. 구글 캘린더 모바일 앱에서는 공유 설정을 바꿀 수 없습니다.",
  },
  {
    title: "연동할 캘린더의 설정 열기",
    body: "왼쪽 ‘내 캘린더’ 목록에서 예약 일정을 넣을 캘린더에 마우스를 올리고, 오른쪽 점 세 개(⋮) → ‘설정 및 공유’를 누릅니다. 예약 일정만 따로 보고 싶다면 ‘다른 캘린더 추가(+) → 새 캘린더 만들기’로 별도 캘린더를 만든 뒤 그 캘린더를 사용하세요.",
  },
  {
    title: "rsvd. 계정과 캘린더 공유하기",
    body: "‘특정 사용자 또는 그룹과 공유’ 항목에서 ‘사용자 및 그룹 추가’를 누르고, 아래에 표시된 rsvd. 서비스 계정 이메일을 입력합니다. 권한은 반드시 ‘일정 변경 권한’으로 선택한 뒤 ‘보내기’를 누르세요. 읽기 권한만 주면 일정을 넣을 수 없습니다.",
  },
  {
    title: "캘린더 ID 복사하기",
    body: "같은 설정 화면을 아래로 내려 ‘캘린더 통합’ 항목의 ‘캘린더 ID’를 복사합니다. 기본 캘린더의 ID는 본인 gmail 주소이고, 새로 만든 캘린더는 ‘…@group.calendar.google.com’ 형태입니다.",
  },
  {
    title: "rsvd.에 붙여넣고 저장하기",
    body: "복사한 캘린더 ID를 프로필 화면 ‘구글캘린더 연동’ 입력란에 붙여넣고 ‘저장’을 누릅니다. 저장할 때 rsvd.가 해당 캘린더에 일정을 넣을 수 있는지 확인하며, 공유 대상이나 권한이 잘못되었으면 ‘틀린 캘린더 값입니다.’가 표시됩니다.",
  },
];

export const GOOGLE_CALENDAR_GUIDE_NOTES: readonly string[] = [
  "연동하면 사장님이 확정한 예약이 ‘[rsvd.예약 - 매장명] 예약자 닉네임 (n명)’ 제목으로 1시간짜리 일정에 추가됩니다. 연락처는 넣지 않습니다.",
  "예약이 취소되면 해당 일정도 캘린더에서 삭제됩니다.",
  "연동을 저장하는 순간 이미 확정되어 있는 앞으로의 예약도 한 번에 추가됩니다.",
  "‘삭제’로 연동을 해제하면 rsvd.가 넣어둔 앞으로의 일정도 함께 삭제됩니다.",
];
