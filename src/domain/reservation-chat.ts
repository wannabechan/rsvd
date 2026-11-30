/**
 * Platform-agnostic reservation-chat domain (copy + message shapes).
 * UI shells (web/native) should call these helpers instead of inlining product copy.
 */

export type ChatRole = "system" | "restaurant" | "guest";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: Date;
  showDatePicker?: boolean;
  /** Contact input after party selection. */
  showContactForm?: boolean;
  /** Final reservation summary + request button. */
  showReservationSummary?: boolean;
};

export type ReservationSummaryFields = {
  spaceName: string;
  dateKey: string;
  time: string;
  partySize: number;
  nickname: string;
  contactPhone: string;
};

/** System speaker label for automated messages. */
export const SYSTEM_SPEAKER = "rsvd.";

const WEEKDAY_SHORT = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function createReservationStartMessage(
  nickname: string,
  spaceName: string,
): ChatMessage {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return {
    id: `reservation-${Date.now()}`,
    role: "system",
    text: `안녕하세요. ${name} 님의 ${store} 예약을 진행합니다. 먼저 예약 희망일을 선택하세요.`,
    createdAt: new Date(),
    showDatePicker: true,
  };
}

export function createReservationCancelMessage(spaceName: string): ChatMessage {
  return {
    id: `reservation-cancel-${Date.now()}`,
    role: "system",
    text: `${spaceName} 예약 진행이 중단되었습니다.`,
    createdAt: new Date(),
  };
}

/** After guest confirms date+time+party on the picker. */
export function createReservationProceedMessage(
  nickname: string,
  spaceName: string,
  dateKey: string,
  time: string,
  partySize: number,
): ChatMessage {
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  const name = nickname.trim() || "회원";
  const weekday = weekdayLabelForDateKey(dateKey);
  return {
    id: `reservation-proceed-${Date.now()}`,
    role: "system",
    text: `${name} 님, ${spaceName} ${month}월 ${day}일 ${time} (${weekday}), ${partySize}명 예약을 진행합니다. 아래에서 필요시 연락드릴 수 있는 연락처를 입력해주세요.`,
    createdAt: new Date(),
  };
}

/** Follow-up system turn that mounts the contact form. */
export function createReservationContactFormMessage(): ChatMessage {
  return {
    id: `reservation-contact-${Date.now()}`,
    role: "system",
    text: "",
    createdAt: new Date(),
    showContactForm: true,
  };
}

/** Final summary card before sending the request to the owner. */
export function createReservationSummaryMessage(): ChatMessage {
  return {
    id: `reservation-summary-${Date.now()}`,
    role: "system",
    text: "",
    createdAt: new Date(),
    showReservationSummary: true,
  };
}

/** After guest taps 예약 요청하기. */
export function createReservationRequestSentMessage(
  spaceName: string,
): ChatMessage {
  return {
    id: `reservation-sent-${Date.now()}`,
    role: "system",
    text: reservationRequestSentText(spaceName),
    createdAt: new Date(),
  };
}

export function reservationRequestSentText(spaceName: string): string {
  return `${spaceName.trim() || "매장"} 사장님께 예약 정보가 전달되었습니다. 사장님의 응답을 기다리고 있습니다.`;
}

/**
 * Rewrite legacy request-sent copy when hydrating stored threads
 * (localStorage / Redis) so existing chats pick up the current wording.
 */
export function modernizeReservationChatMessageText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return text;
  }

  const withThanks =
    /^(.+?) 사장님께 예약 정보를 보내드렸습니다\.\s*사장님 응답이 오면 바로 알려드릴게요\.\s*감사합니다!?$/;
  const thanksMatch = trimmed.match(withThanks);
  if (thanksMatch) {
    return reservationRequestSentText(thanksMatch[1] ?? "매장");
  }

  const affectionBracket =
    /^내가 애정하는 단골집 \[(.+?)\] 사장님께 예약 정보를 보내드렸습니다\.\s*사장님 응답이 오면 바로 알려드릴게요\.\s*감사합니다!?$/;
  const bracketMatch = trimmed.match(affectionBracket);
  if (bracketMatch) {
    return reservationRequestSentText(bracketMatch[1] ?? "매장");
  }

  const affectionPlain =
    /^애정하는 단골집 (.+?) 사장님께 예약 정보를 보내드렸습니다\.\s*사장님 응답이 오면 바로 알려드릴게요\.\s*감사합니다!?$/;
  const plainMatch = trimmed.match(affectionPlain);
  if (plainMatch) {
    return reservationRequestSentText(plainMatch[1] ?? "매장");
  }

  const generic =
    /^단골집 사장님께 예약 정보를 보내드렸습니다\.\s*사장님 응답이 오면 바로 알려드릴게요\.\s*감사합니다!?$/;
  if (generic.test(trimmed)) {
    return reservationRequestSentText("매장");
  }

  return text;
}

export function formatReservationSummaryDate(dateKey: string): string {
  const year = dateKey.slice(0, 4);
  const month = dateKey.slice(5, 7);
  const day = dateKey.slice(8, 10);
  return `${year}. ${month}. ${day}`;
}

export function weekdayLabelForDateKey(dateKey: string): string {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  const date = new Date(year, month - 1, day);
  return `${WEEKDAY_SHORT[date.getDay()]}요일`;
}

/** Heading above the final reservation summary card body. */
export const RESERVATION_SUMMARY_TITLE = "최종 예약 정보";

/** @deprecated Prefer ownerReservationRequestsNoticeLabel in header-chat-notices. */
export function ownerNewReservationRequestLabel(spaceName: string): string {
  const name = spaceName.trim() || "매장";
  return `${name} 예약`;
}

export type ReservationChatDashboardItem = {
  id: string;
  spaceId: string;
  spaceName: string;
  /** ISO timestamp of the latest message (or last activity). */
  lastMessageAt: string;
  lastMessagePreview: string;
  asOwner: boolean;
  guestEmail?: string;
  guestNickname?: string;
};

export function sortReservationChatDashboardItems(
  items: ReservationChatDashboardItem[],
): ReservationChatDashboardItem[] {
  return [...items].sort(
    (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
  );
}

/** Normalize preview text; UI truncates to one line by layout width. */
export function reservationChatPreviewFromText(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return "대화 내용 없음";
  }
  return trimmed;
}

/**
 * Rebuild a completed guest→owner request thread (for server backfill / sync).
 * Timestamps are anchored to `requestedAt` so message order stays stable.
 */
export function buildCompletedReservationRequestMessages(input: {
  spaceName: string;
  nickname: string;
  dateKey: string;
  time: string;
  partySize: number;
  requestedAt: Date;
}): ChatMessage[] {
  const base = input.requestedAt.getTime();
  const at = (offsetMs: number) => new Date(base + offsetMs);
  const start = createReservationStartMessage(input.nickname, input.spaceName);
  start.createdAt = at(-5 * 60_000);
  const proceed = createReservationProceedMessage(
    input.nickname,
    input.spaceName,
    input.dateKey,
    input.time,
    input.partySize,
  );
  proceed.createdAt = at(-4 * 60_000);
  const contact = createReservationContactFormMessage();
  contact.createdAt = at(-3 * 60_000);
  const summary = createReservationSummaryMessage();
  summary.createdAt = at(-2 * 60_000);
  const sent = createReservationRequestSentMessage(input.spaceName);
  sent.createdAt = at(0);
  return [start, proceed, contact, summary, sent];
}

export function formatReservationSummaryLines(
  fields: ReservationSummaryFields,
): string[] {
  const name = fields.nickname.trim() || "회원";
  return [
    `· 매장명: ${fields.spaceName}`,
    `· 날짜: ${formatReservationSummaryDate(fields.dateKey)}`,
    `· 시간: ${fields.time}`,
    `· 인원: ${fields.partySize} 명`,
    `· 이름: ${name}`,
    `· 연락: ${fields.contactPhone}`,
  ];
}

/** Calendar time-table heading for a selected YYYY-MM-DD. */
export function reservationHopeTimeHeading(
  spaceName: string,
  nickname: string,
  dateKey: string,
): string {
  const store = spaceName.trim() || "매장";
  const name = nickname.trim() || "회원";
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `[${store}] ${name} ${month}월 ${day}일 예약 시간`;
}

/** Calendar party-size heading for a selected date + time. */
export function reservationPartySizeHeading(
  spaceName: string,
  nickname: string,
  dateKey: string,
  time: string,
): string {
  const store = spaceName.trim() || "매장";
  const name = nickname.trim() || "회원";
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `[${store}] ${name} ${month}월 ${day}일 ${time} 예약 인원`;
}

export function createGuestMessage(text: string): ChatMessage {
  return {
    id: `guest-${Date.now()}`,
    role: "guest",
    text,
    createdAt: new Date(),
  };
}

export function speakerLabelFor(
  role: ChatRole,
  spaceName: string,
): string | null {
  if (role === "system") {
    return SYSTEM_SPEAKER;
  }
  if (role === "restaurant") {
    return spaceName;
  }
  return null;
}
