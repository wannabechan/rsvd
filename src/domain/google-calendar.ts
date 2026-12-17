/**
 * 구글캘린더 연동 — product copy, eligibility and event shape.
 * Keep free of React/Next/DOM and of server-only APIs so a native shell can
 * reuse it.
 *
 * Model: the owner shares one Google calendar with the rsvd service account
 * (“변경 후 모든 일정 세부정보 확인”) and pastes its Calendar ID. Approved reservations become
 * events there; a cancelled reservation removes its event.
 */

export const GOOGLE_CALENDAR_TITLE = "구글캘린더 연동";
export const GOOGLE_CALENDAR_PLACEHOLDER = "내 캘린더에서 예약 보기";
export const GOOGLE_CALENDAR_GUIDE_LABEL = "캘린더 연동 방법";
export const GOOGLE_CALENDAR_GUIDE_TITLE = "구글 캘린더 연동";
export const GOOGLE_CALENDAR_INVALID_MESSAGE = "틀린 캘린더 값입니다.";
export const GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE =
  "구글 캘린더 연동을 일시적으로 사용할 수 없습니다.";

/** Calendar events are fixed-length: reservations carry no end time. */
export const GOOGLE_CALENDAR_EVENT_MINUTES = 120;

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
    body: "컴퓨터(또는 휴대폰 브라우저의 ‘데스크톱 사이트’)에서 calendar.google.com에 접속해 사장님 gmail 계정으로 로그인합니다.",
  },
  {
    title: "캘린더 설정 열기",
    body: "왼쪽 ‘내 캘린더’ 목록에서 예약 표시를 원하는 캘린더에 마우스를 올리고, 오른쪽 점 세 개(⋮) → ‘설정 및 공유’를 누릅니다.",
  },
  {
    title: "rsvd. 캘린더 서비스 계정 연결하기",
    body: "‘공유 대상 항목에서 ‘사용자 및 그룹 추가’를 누르고, 이메일 입력란에 아래에 표시된 rsvd. 캘린더 서비스 계정 이메일을 입력합니다. 권한은 반드시 ‘변경 후 모든 일정 세부정보 확인’으로 선택한 뒤 ‘보내기’를 누르세요. 읽기 권한만 주면 일정을 넣을 수 없습니다.",
  },
  {
    title: "캘린더 ID 복사하기",
    body: "같은 설정 화면을 아래로 내려 ‘캘린더 통합’ 항목에서 ‘캘린더 ID’를 복사합니다.",
  },
  {
    title: "rsvd. 홈페이지에 저장하기",
    body: "복사한 캘린더 ID를 rsvd. 웹사이트 (www.rsvd.at)의 ‘내 정보 설정’ 화면 ‘구글캘린더 연동’ 입력란에 붙여넣고 ‘저장’을 누릅니다. 이제 준비가 완료되었습니다. 사장님 매장의 예약 일정을 내 구글 캘린더에서 바로 확인할 수 있습니다.\n\n",
  },
];

