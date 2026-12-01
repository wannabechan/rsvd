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
export const SYSTEM_SPEAKER = "rsvd.manager";

const WEEKDAY_SHORT = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function createReservationStartMessage(
  nickname: string,
  spaceName: string,
): ChatMessage {
  return {
    id: `reservation-${Date.now()}`,
    role: "system",
    text: reservationStartText(nickname, spaceName),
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

/** Follow-up applicant turn that mounts the contact form. */
export function createReservationContactFormMessage(): ChatMessage {
  return {
    id: `reservation-contact-${Date.now()}`,
    role: "guest",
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
  nickname: string,
): ChatMessage {
  return {
    id: `reservation-sent-${Date.now()}`,
    role: "system",
    text: reservationRequestSentText(spaceName, nickname),
    createdAt: new Date(),
  };
}

export function reservationRequestSentText(
  spaceName: string,
  nickname: string,
): string {
  const store = spaceName.trim() || "매장";
  const name = nickname.trim() || "회원";
  return `${store} 사장님께 ${name} 님의 예약 정보가 전달되었습니다. 사장님의 응답을 기다리고 있습니다.`;
}

export function reservationStartText(
  nickname: string,
  spaceName: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `안녕하세요. ${name} 님의 ${store} 예약을 진행합니다. 먼저 예약 희망일을 선택하세요.`;
}

/**
 * Rewrite legacy system copy when hydrating stored threads
 * (localStorage / Redis) so existing chats pick up the current wording.
 */
export function modernizeReservationChatMessageText(
  text: string,
  context?: { applicantNickname?: string; spaceName?: string },
): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return text;
  }

  const nickname = context?.applicantNickname?.trim() || "회원";
  const spaceHint = context?.spaceName?.trim() || "";

  // Legacy start: "안녕하세요. {매장} 예약을 진행합니다. 먼저 예약 희망일을 선택하세요."
  const legacyStart =
    /^안녕하세요\.\s*(.+?)\s*예약을 진행합니다\.\s*먼저 예약 희망일을 선택하세요\.?$/;
  const startMatch = trimmed.match(legacyStart);
  if (startMatch) {
    const capturedStore = (startMatch[1] ?? "").trim();
    // Already modern ("… 님의 {매장} 예약을 …") — leave alone.
    if (/님의\s+/.test(capturedStore)) {
      return text;
    }
    return reservationStartText(nickname, capturedStore || spaceHint || "매장");
  }

  // Any legacy/hybrid "…사장님께 …예약 정보…" sent bubble → current copy.
  const affectionBracket = /^내가 애정하는 단골집 \[(.+?)\] 사장님께/;
  const affectionPlain = /^애정하는 단골집 (.+?) 사장님께/;
  const storeFromBracket = trimmed.match(affectionBracket)?.[1];
  const storeFromPlain = trimmed.match(affectionPlain)?.[1];
  const storeFromSimple = trimmed.match(
    /^(.+?) 사장님께 (?:.+? )?예약 정보/,
  )?.[1];
  if (
    /사장님께/.test(trimmed) &&
    /예약 정보/.test(trimmed) &&
    /(보내드렸습니다|전달되었습니다)/.test(trimmed)
  ) {
    let store =
      storeFromBracket?.trim() ||
      storeFromPlain?.trim() ||
      storeFromSimple?.trim() ||
      spaceHint ||
      "매장";
    // Strip leftover prefixes if simple capture grabbed them.
    store = store
      .replace(/^내가 애정하는 단골집\s*/, "")
      .replace(/^애정하는 단골집\s*/, "")
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .trim();
    if (store === "단골집") {
      store = spaceHint || "매장";
    }
    return reservationRequestSentText(store || spaceHint || "매장", nickname);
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

/** CTA on the final reservation summary card. */
export const RESERVATION_REQUEST_BUTTON_LABEL = "예약 요청하기";

/** Disabled CTA label after the guest has submitted the request. */
export const RESERVATION_REQUEST_DONE_BUTTON_LABEL = "예약 요청 완료";

/** Owner preset while a submitted reservation request is still pending. */
export const RESERVATION_OWNER_REJECT_BUTTON_LABEL = "예약 거절하기";

/** Owner preset while a submitted reservation request is still pending. */
export const RESERVATION_OWNER_APPROVE_BUTTON_LABEL = "예약 승인하기";

/**
 * Accessible / plain-text room title while a reservation chat is open.
 * Visual UI uses profile-symbol + store-symbol beside the names.
 */
export function reservationChatInProgressLabel(
  applicantNickname: string,
  spaceName: string,
): string {
  const name = applicantNickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `${name} → ${store}`;
}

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
  /** Unread peer request/message for the viewer. */
  hasUnread?: boolean;
  /** Submitted request still awaiting owner approve/reject. */
  isPendingDecision?: boolean;
};

/**
 * Dashboard order:
 * 1) unread chats
 * 2) pending approve/reject
 * 3) most recent activity
 */
export function sortReservationChatDashboardItems(
  items: ReservationChatDashboardItem[],
): ReservationChatDashboardItem[] {
  return [...items].sort((a, b) => {
    const aUnread = a.hasUnread ? 1 : 0;
    const bUnread = b.hasUnread ? 1 : 0;
    if (bUnread !== aUnread) {
      return bUnread - aUnread;
    }
    const aPending = a.isPendingDecision ? 1 : 0;
    const bPending = b.isPendingDecision ? 1 : 0;
    if (bPending !== aPending) {
      return bPending - aPending;
    }
    return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
  });
}

/** Plain-text dashboard room title (matches in-progress accessible label). */
export function reservationChatDashboardRoomTitle(
  spaceName: string,
  applicantNickname: string,
): string {
  return reservationChatInProgressLabel(applicantNickname, spaceName);
}

/** Normalize preview text; UI truncates to one line by layout width. */
export function reservationChatPreviewFromText(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return "대화 내용 없음";
  }
  return trimmed;
}

/** Dashboard preview prefix for unread chats (trailing space intentional). */
export const RESERVATION_CHAT_DASHBOARD_UNREAD_PREFIX = "새 예약 ";

/** Dashboard preview prefix for read-but-pending chats. */
export const RESERVATION_CHAT_DASHBOARD_PENDING_PREFIX = "예약 진행중 ";

/** Unread wins over pending; otherwise null (no status prefix). */
export function reservationChatDashboardPreviewPrefix(item: {
  hasUnread?: boolean;
  isPendingDecision?: boolean;
}): string | null {
  if (item.hasUnread) {
    return RESERVATION_CHAT_DASHBOARD_UNREAD_PREFIX;
  }
  if (item.isPendingDecision) {
    return RESERVATION_CHAT_DASHBOARD_PENDING_PREFIX;
  }
  return null;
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
  const sent = createReservationRequestSentMessage(
    input.spaceName,
    input.nickname,
  );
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
    `· 예약자: ${name}`,
    `· 인원: ${fields.partySize} 명`,
    `· 연락처: ${fields.contactPhone}`,
  ];
}

/** Calendar time-table heading for a selected YYYY-MM-DD. */
export function reservationHopeTimeHeading(
  spaceName: string,
  dateKey: string,
): string {
  const store = spaceName.trim() || "매장";
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `[${store}] ${month}월 ${day}일 예약 시간`;
}

/** Calendar party-size heading for a selected date + time. */
export function reservationPartySizeHeading(
  spaceName: string,
  dateKey: string,
  time: string,
): string {
  const store = spaceName.trim() || "매장";
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `[${store}] ${month}월 ${day}일 ${time} 예약 인원`;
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
  guestNickname = "",
): string | null {
  if (role === "system") {
    return SYSTEM_SPEAKER;
  }
  if (role === "restaurant") {
    return spaceName.trim() || "매장";
  }
  if (role === "guest") {
    const nick = guestNickname.trim();
    return nick || null;
  }
  return null;
}

/**
 * Right-side / self-tint bubbles depend on who is viewing the thread.
 * Guest view: guest = self. Owner view: restaurant = self. System stays other.
 */
export function isReservationChatSelfMessage(
  role: ChatRole,
  viewingAsOwner: boolean,
): boolean {
  if (role === "system") {
    return false;
  }
  if (viewingAsOwner) {
    return role === "restaurant";
  }
  return role === "guest";
}
