/**
 * Platform-agnostic reservation-chat domain (copy + message shapes).
 * UI shells (web/native) should call these helpers instead of inlining product copy.
 */

import {
  isVisitGuestNoticeMessageId,
  isVisitReviewMessageId,
  isVisitReviewPromptMessageId,
} from "@/domain/visit-review";

export type ChatRole = "system" | "restaurant" | "guest";

export type ReservationSummaryFields = {
  spaceName: string;
  dateKey: string;
  time: string;
  partySize: number;
  nickname: string;
  contactPhone: string;
};

export type RestaurantSenderRole = "owner" | "manager";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: Date;
  /** Store-side speaker role for restaurant bubbles ("owner" | "manager"). */
  restaurantSender?: RestaurantSenderRole;
  showDatePicker?: boolean;
  /** Contact input after party selection. */
  showContactForm?: boolean;
  /** Final reservation summary + request button. */
  showReservationSummary?: boolean;
  /** Owner-approved confirmation card (same layout as summary). */
  showReservationConfirmedSummary?: boolean;
  /**
   * Frozen booking rows for summary/confirmed cards.
   * Survives cancel-done clearing live thread picker fields.
   */
  reservationSummary?: ReservationSummaryFields;
};

/** Build summary card fields from live thread picker state. */
export function reservationSummaryFieldsFromBooking(input: {
  spaceName: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
  nickname: string;
  contactPhone: string;
}): ReservationSummaryFields | null {
  const dateKey = input.dateKey?.trim() ?? "";
  const time = input.time?.trim() ?? "";
  if (!dateKey || !time || input.partySize == null) {
    return null;
  }
  return {
    spaceName: input.spaceName.trim() || "매장",
    dateKey,
    time,
    partySize: input.partySize,
    nickname: input.nickname.trim() || "회원",
    contactPhone: input.contactPhone.trim(),
  };
}

/**
 * Attach booking snapshot to summary/confirmed rows that lack one.
 * Used on submit / approve / cancel-done so cards keep content after reset.
 */
export function stampReservationSummaryOnMessages<
  T extends {
    showReservationSummary?: boolean;
    showReservationConfirmedSummary?: boolean;
    reservationSummary?: ReservationSummaryFields;
  },
>(messages: T[], fields: ReservationSummaryFields): T[] {
  return messages.map((message) => {
    if (
      !(
        message.showReservationSummary ||
        message.showReservationConfirmedSummary
      ) ||
      message.reservationSummary
    ) {
      return message;
    }
    return { ...message, reservationSummary: fields };
  });
}

/** System speaker label for automated messages. */
export const SYSTEM_SPEAKER = "rsvd.";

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
export function createReservationSummaryMessage(
  fields?: ReservationSummaryFields | null,
): ChatMessage {
  return {
    id: `reservation-summary-${Date.now()}`,
    role: "system",
    text: "",
    createdAt: new Date(),
    showReservationSummary: true,
    ...(fields ? { reservationSummary: fields } : {}),
  };
}

/** After owner taps 예약 승인하기 — confirmed summary card (from the store). */
export function createReservationConfirmedSummaryMessage(
  fields?: ReservationSummaryFields | null,
): ChatMessage {
  return {
    id: `reservation-confirmed-${Date.now()}`,
    role: "restaurant",
    text: "",
    createdAt: new Date(),
    showReservationConfirmedSummary: true,
    ...(fields ? { reservationSummary: fields } : {}),
  };
}

/** Right after the confirmed summary card — free-chat window intro. */
export function createReservationFreeChatOpenMessage(
  nickname: string,
  spaceName: string,
): ChatMessage {
  const now = Date.now();
  return {
    id: `reservation-free-chat-${now}`,
    role: "system",
    text: reservationFreeChatOpenText(nickname, spaceName),
    // Keep after the confirmed card when both are created in the same tick.
    createdAt: new Date(now + 1),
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

export function reservationFreeChatOpenText(
  nickname: string,
  spaceName: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `${name} 님과 ${store} 매장의 예약이 완료되었습니다. 이제 예약일까지 자유 대화가 가능합니다. 궁금한 질문이나 전달해야 할 사항이 있다면 편하게 이야기 나누세요.`;
}

/** Stable id so Redis lazy-inject stays idempotent per reserved date. */
export function reservationDayMorningMessageId(dateKey: string): string {
  return `reservation-day-morning:${dateKey.trim()}`;
}

export function isReservationDayMorningMessageId(
  id: string | null | undefined,
): boolean {
  return (
    typeof id === "string" && id.startsWith("reservation-day-morning:")
  );
}

/** Reservation-day 09:30 (Asia/Seoul) system copy. */
export function reservationDayMorningText(
  nickname: string,
  spaceName: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `오늘은 ${name} 님이 애정하는 단골집, ${store} 예약일입니다. 시간에 맞추어 방문 부탁드립니다. 맛있게 드세요!`;
}

function isAtOrAfterSeoulDateTime(
  dateKey: string | null | undefined,
  timeHm: string,
  now: Date,
): boolean {
  const key = typeof dateKey === "string" ? dateKey.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !/^\d{2}:\d{2}$/.test(timeHm)) {
    return false;
  }
  const threshold = new Date(`${key}T${timeHm}:00+09:00`);
  if (Number.isNaN(threshold.getTime())) {
    return false;
  }
  return now.getTime() >= threshold.getTime();
}

/**
 * True once Asia/Seoul clock reaches 09:30 on the reserved date
 * (also true any time after that instant).
 */
export function isReservationDayMorningDue(
  dateKey: string | null | undefined,
  now: Date = new Date(),
): boolean {
  return isAtOrAfterSeoulDateTime(dateKey, "09:30", now);
}

/**
 * Shared-slot chip above composer: inactive on/after reservation-day 00:05
 * (Asia/Seoul). Guest self-service cancel uses this gate.
 */
export function isSharedReservationSlotChipDisabled(input: {
  selectedDate: string | null | undefined;
  now?: Date;
}): boolean {
  return isAtOrAfterSeoulDateTime(
    input.selectedDate,
    "00:05",
    input.now ?? new Date(),
  );
}

/** Admin-registered store cancel: blocked from slot start − 3h (Asia/Seoul). */
export const ADMIN_RESERVATION_CANCEL_CUTOFF_BEFORE_SLOT_MS = 3 * 60 * 60 * 1000;

/**
 * Cancel cutoff for the shared slot-chip X / cancel wizard.
 * - Guest: reservation-day 00:05 (Asia/Seoul)
 * - Admin-registered (store cancel): reserved slot start − 3h
 */
export function isReservationCancelCutoffReached(input: {
  selectedDate: string | null | undefined;
  selectedTime?: string | null | undefined;
  adminRegistered?: boolean;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  if (input.adminRegistered) {
    const dateKey =
      typeof input.selectedDate === "string" ? input.selectedDate.trim() : "";
    const time =
      typeof input.selectedTime === "string" ? input.selectedTime.trim() : "";
    if (!dateKey || !time) {
      return false;
    }
    const slotStart = reservationSlotStartsAt(dateKey, time);
    if (!slotStart) {
      return false;
    }
    return (
      now.getTime() >=
      slotStart.getTime() - ADMIN_RESERVATION_CANCEL_CUTOFF_BEFORE_SLOT_MS
    );
  }
  return isSharedReservationSlotChipDisabled({
    selectedDate: input.selectedDate,
    now,
  });
}

export function createReservationDayMorningMessage(
  nickname: string,
  spaceName: string,
  dateKey: string,
): ChatMessage {
  const key = dateKey.trim();
  const atNineThirty = new Date(`${key}T09:30:00+09:00`);
  return {
    id: reservationDayMorningMessageId(key),
    role: "system",
    text: reservationDayMorningText(nickname, spaceName),
    createdAt: Number.isNaN(atNineThirty.getTime()) ? new Date() : atNineThirty,
  };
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

  // Legacy cancel ask (님께서): "{이름} 님께서 {매장} 예약 취소를 희망하시는 게 맞을까요? {슬롯} 예약을 취소하시겠습니까?"
  const legacyCancelAskKkeseo =
    /^(.+?) 님께서 (.+?) 예약 취소를 희망하시는 게 맞을까요\? (\d{1,2}월 \d{1,2}일 \d{2}:\d{2}) 예약을 취소하시겠습니까\?$/;
  const cancelAskKkeseoMatch = trimmed.match(legacyCancelAskKkeseo);
  if (cancelAskKkeseoMatch) {
    const legacyName = (cancelAskKkeseoMatch[1] ?? "").trim() || nickname;
    const legacyStore =
      (cancelAskKkeseoMatch[2] ?? "").trim() || spaceHint || "매장";
    const legacySlot = (cancelAskKkeseoMatch[3] ?? "").trim();
    return `${legacyName} 님의 ${legacyStore} 예약 취소를 희망하시는 게 맞을까요? ${legacySlot} 예약을 취소하시겠습니까?`;
  }

  // Collapse duplicated hope clauses from prior modernize false-positives.
  const cancelAskHopeCount = (
    trimmed.match(/예약 취소를 희망하시는 게 맞을까요\?/g) ?? []
  ).length;
  if (cancelAskHopeCount > 1) {
    const cancelAskDup =
      /^(.+?) 님의 (.+?)(?: 예약 취소를 희망하시는 게 맞을까요\?)+ (\d{1,2}월 \d{1,2}일 \d{2}:\d{2}) 예약을 취소하시겠습니까\?$/;
    const dupMatch = trimmed.match(cancelAskDup);
    if (dupMatch) {
      const legacyName = (dupMatch[1] ?? "").trim() || nickname;
      const legacyStore = (dupMatch[2] ?? "").trim() || spaceHint || "매장";
      const legacySlot = (dupMatch[3] ?? "").trim();
      return `${legacyName} 님의 ${legacyStore} 예약 취소를 희망하시는 게 맞을까요? ${legacySlot} 예약을 취소하시겠습니까?`;
    }
  }

  // Legacy cancel ask: "{이름} 님의 {매장} {슬롯} 예약을 취소하시겠습니까?"
  // Skip when already modern — otherwise the hope clause is captured as "store"
  // and duplicated on every hydrate/modernize pass.
  if (!/예약 취소를 희망하시는 게 맞을까요\?/.test(trimmed)) {
    const legacyCancelAsk =
      /^(.+?) 님의 (.+?) (\d{1,2}월 \d{1,2}일 \d{2}:\d{2}) 예약을 취소하시겠습니까\?$/;
    const cancelAskMatch = trimmed.match(legacyCancelAsk);
    if (cancelAskMatch) {
      const legacyName = (cancelAskMatch[1] ?? "").trim() || nickname;
      const legacyStore =
        (cancelAskMatch[2] ?? "").trim() || spaceHint || "매장";
      const legacySlot = (cancelAskMatch[3] ?? "").trim();
      return `${legacyName} 님의 ${legacyStore} 예약 취소를 희망하시는 게 맞을까요? ${legacySlot} 예약을 취소하시겠습니까?`;
    }
  }

  // Legacy owner reject ask → single confirm sentence with slot.
  const legacyOwnerRejectAsk =
    /^(.+?) 운영 상황의 이유로 (.+?) 님(?:께서|의) (?:예약 요청을 거절하시는 게 맞을까요\?(?: 예약 취소를 희망하시는 게 맞을까요\?)? )?(\d{1,2}월 \d{1,2}일 \d{2}:\d{2}) 예약을 (?:취소|거절)하시겠습니까\?$/;
  const ownerRejectAskMatch = trimmed.match(legacyOwnerRejectAsk);
  if (ownerRejectAskMatch) {
    const legacyStore =
      (ownerRejectAskMatch[1] ?? "").trim() || spaceHint || "매장";
    const legacyName = (ownerRejectAskMatch[2] ?? "").trim() || nickname;
    const legacySlot = (ownerRejectAskMatch[3] ?? "").trim();
    return `${legacyStore} 운영 상황의 이유로 ${legacyName} 님께서 요청하신 ${legacySlot} 예약 거절을 원하실 경우 아래의 <예약 거절> 버튼을 누르고 거절 사유를 선택해주세요.`;
  }

  if (trimmed.includes('예약 요청을 취소합니다.')) {
    return trimmed.replaceAll(
      '예약 요청을 취소합니다.',
      '예약 요청을 취소하였습니다.',
    );
  }

  // sold_out reject done/final: "...사정의 이유로" → "...부득이한 사정으로"
  let next = trimmed;
  if (next.includes("재료 소진 등의 사정의 이유로")) {
    next = next.replaceAll(
      "재료 소진 등의 사정의 이유로",
      "재료 소진 등의 부득이한 사정으로",
    );
  }

  // Legacy owner-reject done: "{사유} {이름} 님께서 {매장} {날짜} 예약이 취소되었습니다."
  const rejectDoneKkeseo =
    /^(.+?) 님께서 (.+?) (\d{1,2}월 \d{1,2}일) 예약이 취소되었습니다\.$/;
  const rejectDoneMatch = next.match(rejectDoneKkeseo);
  if (rejectDoneMatch) {
    const causeAndName = (rejectDoneMatch[1] ?? "").trim();
    const store = (rejectDoneMatch[2] ?? "").trim() || spaceHint || "매장";
    const day = (rejectDoneMatch[3] ?? "").trim();
    return `${causeAndName} 님, ${store} ${day} 예약이 취소되었습니다.`;
  }

  return next === trimmed ? text : next;
}

export function formatReservationSummaryDate(dateKey: string): string {
  const year = dateKey.slice(0, 4);
  const month = dateKey.slice(5, 7);
  const day = dateKey.slice(8, 10);
  return `${year}. ${month}. ${day}`;
}

/**
 * Compact shared-slot label above free-text composer: `M월 D일 HH:mm`.
 * Returns null when date/time are missing or invalid.
 */
export function formatSharedReservationSlotChipLabel(
  dateKey: string | null | undefined,
  time: string | null | undefined,
): string | null {
  const key = typeof dateKey === "string" ? dateKey.trim() : "";
  const slot = typeof time === "string" ? time.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !/^\d{2}:\d{2}$/.test(slot)) {
    return null;
  }
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (!Number.isFinite(month) || !Number.isFinite(day) || month < 1 || day < 1) {
    return null;
  }
  return `${month}월 ${day}일 ${slot}`;
}

/** `M월 D일` for cancel-complete copy (no time). */
export function formatReservationSlotDateLabel(
  dateKey: string | null | undefined,
): string | null {
  const key = typeof dateKey === "string" ? dateKey.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return null;
  }
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (!Number.isFinite(month) || !Number.isFinite(day) || month < 1 || day < 1) {
    return null;
  }
  return `${month}월 ${day}일`;
}

/** Guest-only cancel wizard steps (owner never runs this). */
export type GuestReservationCancelFlowKind =
  | "ask"
  | "continue"
  | "final_ask"
  | "done"
  /** Cancel cutoff reached: abort cancel and keep the reservation. */
  | "day_blocked"
  /** Withdraw a submitted request before the owner decides (shared). */
  | "request_cancel";

export function isGuestReservationCancelFlowMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith("guest-cancel-");
}

export function isOwnerReservationRejectFlowMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith("owner-reject-");
}

export function isReservationCancelOrRejectDoneMessageId(
  id: string | null | undefined,
): boolean {
  return (
    typeof id === "string" &&
    (id.startsWith("guest-cancel-done-") ||
      id.startsWith("guest-cancel-request_cancel-") ||
      id.startsWith("owner-reject-done-") ||
      // Approve-failure reset ends the booking cycle (viewer-private pair).
      isApproveFailureSystemMessageId(id))
  );
}

/** Guest-visible copy after Club/sync approve failure and thread reset. */
export const RESERVATION_APPROVE_FAILURE_GUEST_TEXT =
  "예약 과정에 오류가 발생하였습니다. 다시 예약 진행 부탁드립니다.";

/** Store-side copy (owner / supervisor / staff) for Club/sync approve failure. */
export const RESERVATION_APPROVE_FAILURE_STORE_TEXT =
  "예약 과정에 오류가 발생하였습니다. 손님께도 전달 드리겠습니다.";

/** Shared copy when approve fails because the slot is sold out / too soon. */
export const RESERVATION_APPROVE_FAILURE_SOLD_OUT_TEXT =
  "선택하신 시간은 예약이 마감되었습니다.";

/** Header / push label when an approve attempt resets the guest request. */
export const RESERVATION_APPROVE_FAILURE_NOTICE_LABEL = "예약 요청 실패";

export type ReservationApproveFailureReason = "club_sync" | "slot_sold_out";

/** Shared notice when Club cancel sync fails — booking stays approved. */
export const RESERVATION_CANCEL_SYNC_FAILURE_TEXT =
  "예약 취소가 완료되지 않았습니다. 예약 내역이 그대로 유지됩니다. 잠시 후 다시 시도해 주세요.";

const APPROVE_FAIL_GUEST_PREFIX = "approve-fail-guest-";
const APPROVE_FAIL_STORE_PREFIX = "approve-fail-store-";
const CANCEL_SYNC_FAIL_PREFIX = "cancel-sync-fail-";

export function isApproveFailureGuestMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(APPROVE_FAIL_GUEST_PREFIX);
}

export function isApproveFailureStoreMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(APPROVE_FAIL_STORE_PREFIX);
}

export function isApproveFailureSystemMessageId(
  id: string | null | undefined,
): boolean {
  return (
    isApproveFailureGuestMessageId(id) || isApproveFailureStoreMessageId(id)
  );
}

export function isCancelSyncFailureMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(CANCEL_SYNC_FAIL_PREFIX);
}

/** Dual system rows after approve failure — filtered per viewer. */
export function createApproveFailureSystemMessages(
  reason: ReservationApproveFailureReason = "club_sync",
): {
  guest: ChatMessage;
  store: ChatMessage;
} {
  const createdAt = new Date();
  if (reason === "slot_sold_out") {
    const text = RESERVATION_APPROVE_FAILURE_SOLD_OUT_TEXT;
    return {
      guest: {
        id: createChatMessageId("approve-fail-guest"),
        role: "system",
        text,
        createdAt,
      },
      store: {
        id: createChatMessageId("approve-fail-store"),
        role: "system",
        text,
        createdAt,
      },
    };
  }
  return {
    guest: {
      id: createChatMessageId("approve-fail-guest"),
      role: "system",
      text: RESERVATION_APPROVE_FAILURE_GUEST_TEXT,
      createdAt,
    },
    store: {
      id: createChatMessageId("approve-fail-store"),
      role: "system",
      text: RESERVATION_APPROVE_FAILURE_STORE_TEXT,
      createdAt,
    },
  };
}

/** Shared system row when Club cancel sync fails (reservation kept). */
export function createCancelSyncFailureMessage(): ChatMessage {
  return {
    id: createChatMessageId("cancel-sync-fail"),
    role: "system",
    text: RESERVATION_CANCEL_SYNC_FAILURE_TEXT,
    createdAt: new Date(),
  };
}

/**
 * Guest cancel wizard rows before final done — actor-only (owner must not see).
 * Includes ask/continue/final_ask/day_blocked.
 */
export function isPrivateGuestCancelFlowMessageId(
  id: string | null | undefined,
): boolean {
  return (
    isGuestReservationCancelFlowMessageId(id) &&
    !isReservationCancelOrRejectDoneMessageId(id)
  );
}

/**
 * Guest booking-input steps before the final 예약 요청하기 — actor-only.
 * Owner still sees summary + request-sent (the delivered request package).
 */
export function isPrivateGuestBookingProcessMessage(message: {
  id?: string;
  showDatePicker?: boolean;
  showContactForm?: boolean;
}): boolean {
  const id = typeof message.id === "string" ? message.id : "";
  if (message.showDatePicker || /^reservation-\d+$/.test(id)) {
    return true;
  }
  if (id.startsWith("reservation-cancel-")) {
    return true;
  }
  if (id.startsWith("reservation-proceed-")) {
    return true;
  }
  if (message.showContactForm || id.startsWith("reservation-contact-")) {
    return true;
  }
  return false;
}

/**
 * Owner reject wizard rows before final done — actor-only (guest must not see).
 * Includes ask/continue/reason_ask/final_ask.
 */
export function isPrivateOwnerRejectFlowMessageId(
  id: string | null | undefined,
): boolean {
  return (
    isOwnerReservationRejectFlowMessageId(id) &&
    !isReservationCancelOrRejectDoneMessageId(id)
  );
}

/**
 * Strip counterpart-private rows for a viewer:
 * - owner: guest cancel mid-wizard + guest booking-input process
 * - guest: owner reject mid-wizard
 * - adminRegistered: cancel mid-wizard is store-driven → owner sees, guest does not
 * - approve-fail: guest vs store system copy (dual rows)
 */
export function filterReservationChatMessagesForViewer<
  T extends {
    id: string;
    showDatePicker?: boolean;
    showContactForm?: boolean;
  },
>(
  messages: readonly T[],
  viewer: "guest" | "owner",
  options?: { adminRegistered?: boolean },
): T[] {
  const adminRegistered = Boolean(options?.adminRegistered);
  return messages.filter((message) => {
    if (isPrivateGuestCancelFlowMessageId(message.id)) {
      if (adminRegistered) {
        return viewer === "owner";
      }
      if (viewer === "owner") {
        return false;
      }
    }
    if (viewer === "owner" && isPrivateGuestBookingProcessMessage(message)) {
      return false;
    }
    // 방문 평가 prompt/reply are owner-only.
    if (viewer === "guest" && isVisitReviewMessageId(message.id)) {
      return false;
    }
    // Guest visit-outcome notice is guest-only (owner keeps their review reply).
    if (viewer === "owner" && isVisitGuestNoticeMessageId(message.id)) {
      return false;
    }
    if (viewer === "guest" && isPrivateOwnerRejectFlowMessageId(message.id)) {
      return false;
    }
    // Approve-failure notices are viewer-private (dual system copy).
    if (viewer === "guest" && isApproveFailureStoreMessageId(message.id)) {
      return false;
    }
    if (viewer === "owner" && isApproveFailureGuestMessageId(message.id)) {
      return false;
    }
    return true;
  });
}

/** Booking-cycle start: date picker row or `reservation-{digits}` start id. */
export function isReservationCycleStartMessage(row: {
  id?: string;
  showDatePicker?: boolean;
}): boolean {
  return (
    Boolean(row.showDatePicker) ||
    (typeof row.id === "string" && /^reservation-\d+$/.test(row.id))
  );
}

/**
 * Hide summary/confirmed card widgets from earlier booking cycles.
 * Keeps message text/history; stops old cards stacking above a new confirmation.
 * Current cycle = after the latest cancel/reject-done, from the latest start
 * (date-picker / start id) when present.
 */
export function archivePastReservationCardWidgets<
  T extends {
    id: string;
    showDatePicker?: boolean;
    showReservationSummary?: boolean;
    showReservationConfirmedSummary?: boolean;
  },
>(messages: T[]): T[] {
  let lastDoneIndex = -1;
  for (let index = 0; index < messages.length; index += 1) {
    if (isReservationCancelOrRejectDoneMessageId(messages[index]?.id)) {
      lastDoneIndex = index;
    }
  }
  // Latest start after the last done — not the earliest (rebook / multi-start).
  let cycleStartIndex = lastDoneIndex + 1;
  for (let index = lastDoneIndex + 1; index < messages.length; index += 1) {
    const row = messages[index];
    if (row && isReservationCycleStartMessage(row)) {
      cycleStartIndex = index;
    }
  }
  return messages.map((message, index) => {
    if (index >= cycleStartIndex) {
      return message;
    }
    if (
      !message.showReservationSummary &&
      !message.showReservationConfirmedSummary
    ) {
      return message;
    }
    return {
      ...message,
      showReservationSummary: undefined,
      showReservationConfirmedSummary: undefined,
    };
  });
}

/**
 * Clear every summary/confirmed card widget (new booking start before a start
 * row exists yet — e.g. post-session rebook with no cancel-done boundary).
 */
export function archiveAllReservationCardWidgets<
  T extends {
    showReservationSummary?: boolean;
    showReservationConfirmedSummary?: boolean;
  },
>(messages: T[]): T[] {
  return messages.map((message) => {
    if (
      !message.showReservationSummary &&
      !message.showReservationConfirmedSummary
    ) {
      return message;
    }
    return {
      ...message,
      showReservationSummary: undefined,
      showReservationConfirmedSummary: undefined,
    };
  });
}

/**
 * True when a cancel/reject-done lands after this card and before the next
 * booking-cycle start (so a later cycle's cancel does not mark older cards).
 */
export function hasGuestCancelDoneAfterMessage(
  messageId: string,
  messages: Array<{ id: string; showDatePicker?: boolean }>,
): boolean {
  const index = messages.findIndex((message) => message.id === messageId);
  if (index < 0) {
    return false;
  }
  let nextCycleStart = messages.length;
  for (let cursor = index + 1; cursor < messages.length; cursor += 1) {
    if (isReservationCycleStartMessage(messages[cursor])) {
      nextCycleStart = cursor;
      break;
    }
  }
  return messages
    .slice(index + 1, nextCycleStart)
    .some((message) => isReservationCancelOrRejectDoneMessageId(message.id));
}

/**
 * Request-summary CTA lock for one card.
 * Current draft stays "예약 요청하기" until submit; older cards after a
 * cancel-done (or while a live request/decision exists) stay completed.
 */
export function isReservationSummaryRequestLocked(input: {
  messageId: string;
  messages: Array<{ id: string }>;
  requestSubmitted: boolean;
  ownerDecision?: "approved" | "rejected" | null;
}): boolean {
  if (input.requestSubmitted || input.ownerDecision != null) {
    return true;
  }
  return hasGuestCancelDoneAfterMessage(input.messageId, input.messages);
}

/**
 * Invert request summary from contact-confirm until owner approve,
 * unless this card was archived by a later cancel-done.
 */
export function shouldEmphasizeReservationRequestSummary(input: {
  messageId: string;
  messages: Array<{ id: string }>;
  ownerDecision?: "approved" | "rejected" | null;
}): boolean {
  if (input.ownerDecision === "approved") {
    return false;
  }
  return !hasGuestCancelDoneAfterMessage(input.messageId, input.messages);
}

/** Active in-chat prompt for guest cancel buttons under that system row. */
export function guestCancelPromptStepFromMessageId(
  id: string | null | undefined,
): "confirm" | "final" | null {
  if (typeof id !== "string") {
    return null;
  }
  if (id.startsWith("guest-cancel-ask-")) {
    return "confirm";
  }
  if (id.startsWith("guest-cancel-final_ask-")) {
    return "final";
  }
  return null;
}

/**
 * Open cancel-wizard step from thread history (survives leave/re-enter).
 * Terminal rows (`continue` / `done` / `day_blocked`) clear the step.
 */
export function activeGuestCancelUiStepFromMessages(
  messages: ReadonlyArray<{ id: string }>,
): "confirm" | "final" | null {
  let step: "confirm" | "final" | null = null;
  for (const message of messages) {
    const id = message.id;
    if (!isGuestReservationCancelFlowMessageId(id)) {
      continue;
    }
    if (id.startsWith("guest-cancel-ask-")) {
      step = "confirm";
      continue;
    }
    if (id.startsWith("guest-cancel-final_ask-")) {
      step = "final";
      continue;
    }
    if (
      id.startsWith("guest-cancel-continue-") ||
      id.startsWith("guest-cancel-done-") ||
      id.startsWith("guest-cancel-request_cancel-") ||
      id.startsWith("guest-cancel-day_blocked-")
    ) {
      step = null;
    }
  }
  return step;
}

export const RESERVATION_CANCEL_KEEP_BUTTON_LABEL = "예약 유지";
export const RESERVATION_CANCEL_PROCEED_BUTTON_LABEL = "예약 취소";
export const RESERVATION_CANCEL_CONFIRM_BUTTON_LABEL = "취소 확정";
export const RESERVATION_CANCEL_INPUT_PLACEHOLDER = "예약 취소 진행중";
/** Guest footer while a submitted request awaits owner decision. */
export const RESERVATION_GUEST_PENDING_CANCEL_BUTTON_LABEL = "예약 요청 취소";

export function reservationCancelAskText(
  nickname: string,
  spaceName: string,
  dateKey: string,
  time: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  const slot =
    formatSharedReservationSlotChipLabel(dateKey, time) ??
    `${dateKey} ${time}`.trim();
  return `${name} 님의 ${store} 예약 취소를 희망하시는 게 맞을까요? ${slot} 예약을 취소하시겠습니까?`;
}

export function reservationCancelContinueText(
  nickname: string,
  spaceName: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `${name} 님의 ${store} 예약이 계속됩니다.`;
}

export function reservationCancelFinalAskText(): string {
  return "예약 취소가 완료되면 같은 일정의 재예약이 힘들 수도 있습니다. 최종 취소를 확정하시겠습니까?";
}

export function reservationCancelDoneText(
  nickname: string,
  spaceName: string,
  dateKey: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  const day = formatReservationSlotDateLabel(dateKey) ?? dateKey;
  return `${name} 님의 ${store} ${day} 예약이 취소되었습니다.`;
}

/** Guest withdraws a pending request before owner approve/reject. */
export function reservationRequestCancelText(
  nickname: string,
  spaceName: string,
  dateKey: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  const day = formatReservationSlotDateLabel(dateKey) ?? dateKey;
  return `${name} 님께서 ${day} ${store} 예약 요청을 취소하였습니다.`;
}

/** Guest: after reservation-day 00:05 — cancel wizard cannot proceed. */
export function reservationCancelDayBlockedText(spaceName: string): string {
  const store = spaceName.trim() || "매장";
  return `당일 취소는 불가능합니다. ${store} 방문 예약을 유지합니다.`;
}

/** Admin-registered: after slot start − 3h — store cancel cannot proceed. */
export function reservationAdminCancelCutoffBlockedText(
  spaceName: string,
): string {
  const store = spaceName.trim() || "매장";
  return `예약 시간 3시간 전 이후에는 취소할 수 없습니다. ${store} 방문 예약을 유지합니다.`;
}

export function createGuestReservationCancelFlowMessage(
  kind: GuestReservationCancelFlowKind,
  input: {
    nickname: string;
    spaceName: string;
    dateKey: string;
    time: string;
    adminRegistered?: boolean;
  },
): ChatMessage {
  const text =
    kind === "ask"
      ? reservationCancelAskText(
          input.nickname,
          input.spaceName,
          input.dateKey,
          input.time,
        )
      : kind === "continue"
        ? reservationCancelContinueText(input.nickname, input.spaceName)
        : kind === "final_ask"
          ? reservationCancelFinalAskText()
          : kind === "day_blocked"
            ? input.adminRegistered
              ? reservationAdminCancelCutoffBlockedText(input.spaceName)
              : reservationCancelDayBlockedText(input.spaceName)
            : kind === "request_cancel"
              ? reservationRequestCancelText(
                  input.nickname,
                  input.spaceName,
                  input.dateKey,
                )
              : reservationCancelDoneText(
                  input.nickname,
                  input.spaceName,
                  input.dateKey,
                );
  return {
    id: `guest-cancel-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: "system",
    text,
    createdAt: new Date(),
  };
}

/** Owner reject wizard while a submitted request awaits decision. */
export type OwnerReservationRejectFlowKind =
  | "ask"
  | "continue"
  | "reason_ask"
  | "final_ask"
  | "done";

export type OwnerReservationRejectReason =
  | "no_seat"
  | "closed"
  | "sold_out"
  | "other";

export const OWNER_RESERVATION_REJECT_REASONS: ReadonlyArray<{
  id: OwnerReservationRejectReason;
  /** Chip / button text. */
  label: string;
  /** Phrase embedded in final_ask / done system copy. */
  messageLabel: string;
}> = [
  { id: "no_seat", label: "만석", messageLabel: "매장 만석" },
  {
    id: "closed",
    label: "휴무",
    messageLabel: "정기 또는 임시 휴무",
  },
  {
    id: "sold_out",
    label: "재료사정",
    messageLabel: "재료 소진 등의 부득이한 사정",
  },
  { id: "other", label: "기타", messageLabel: "매장의 부득이한 상황" },
];

/** Button label for a reject reason chip. */
export function ownerRejectReasonLabel(
  reason: OwnerReservationRejectReason | null | undefined,
): string {
  if (!reason) {
    return "기타";
  }
  return (
    OWNER_RESERVATION_REJECT_REASONS.find((row) => row.id === reason)?.label ??
    "기타"
  );
}

/** Reason phrase shown in follow-up cancel/reject system messages. */
export function ownerRejectReasonMessageLabel(
  reason: OwnerReservationRejectReason | null | undefined,
): string {
  if (!reason) {
    return "매장의 부득이한 상황";
  }
  return (
    OWNER_RESERVATION_REJECT_REASONS.find((row) => row.id === reason)
      ?.messageLabel ?? "매장의 부득이한 상황"
  );
}

/** `${reason}의 이유로` / sold_out → `${reason}으로`. */
export function ownerRejectReasonCausePhrase(
  reason: OwnerReservationRejectReason | null | undefined,
): string {
  const label = ownerRejectReasonMessageLabel(reason);
  if (reason === "sold_out") {
    return `${label}으로`;
  }
  return `${label}의 이유로`;
}

export function parseOwnerRejectReason(
  value: string | null | undefined,
): OwnerReservationRejectReason | null {
  return value === "no_seat" ||
    value === "closed" ||
    value === "sold_out" ||
    value === "other"
    ? value
    : null;
}

/** Parse reason from `owner-reject-final_ask-{reason}-…` / `owner-reject-done-{reason}-…`. */
export function ownerRejectReasonFromMessageId(
  id: string | null | undefined,
): OwnerReservationRejectReason | null {
  if (typeof id !== "string") {
    return null;
  }
  const match = /^owner-reject-(?:final_ask|done)-([a-z_]+)-/.exec(id);
  return match ? parseOwnerRejectReason(match[1]) : null;
}

export function reservationOwnerRejectAskText(
  nickname: string,
  spaceName: string,
  dateKey: string,
  time: string,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  const slot =
    formatSharedReservationSlotChipLabel(dateKey, time) ??
    `${dateKey} ${time}`.trim();
  return `${store} 운영 상황의 이유로 ${name} 님께서 요청하신 ${slot} 예약 거절을 원하실 경우 아래의 <예약 거절> 버튼을 누르고 거절 사유를 선택해주세요.`;
}

export function reservationOwnerRejectReasonAskText(spaceName: string): string {
  const store = spaceName.trim() || "매장";
  return `${store}의 예약 거절 이유를 선택하세요.`;
}

export function reservationOwnerRejectFinalAskText(
  reason: OwnerReservationRejectReason,
): string {
  return `${ownerRejectReasonCausePhrase(reason)} 최종 취소를 확정하시겠습니까?`;
}

export function reservationOwnerRejectDoneText(
  nickname: string,
  spaceName: string,
  dateKey: string,
  reason: OwnerReservationRejectReason,
): string {
  const name = nickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  const day = formatReservationSlotDateLabel(dateKey) ?? dateKey;
  return `${ownerRejectReasonCausePhrase(reason)} ${name} 님, ${store} ${day} 예약이 취소되었습니다.`;
}

/** Active in-chat prompt for owner reject buttons under that system row. */
export function ownerRejectPromptStepFromMessageId(
  id: string | null | undefined,
): "confirm" | "reason" | "final" | null {
  if (typeof id !== "string") {
    return null;
  }
  if (id.startsWith("owner-reject-ask-")) {
    return "confirm";
  }
  if (id.startsWith("owner-reject-reason_ask-")) {
    return "reason";
  }
  if (id.startsWith("owner-reject-final_ask-")) {
    return "final";
  }
  return null;
}

/**
 * Open owner-reject wizard step from thread history (survives leave/re-enter).
 * Terminal rows (`continue` / `done`) clear the step.
 */
export function activeOwnerRejectUiStepFromMessages(
  messages: ReadonlyArray<{ id: string }>,
): "confirm" | "reason" | "final" | null {
  let step: "confirm" | "reason" | "final" | null = null;
  for (const message of messages) {
    const id = message.id;
    if (!isOwnerReservationRejectFlowMessageId(id)) {
      continue;
    }
    if (id.startsWith("owner-reject-ask-")) {
      step = "confirm";
      continue;
    }
    if (id.startsWith("owner-reject-reason_ask-")) {
      step = "reason";
      continue;
    }
    if (id.startsWith("owner-reject-final_ask-")) {
      step = "final";
      continue;
    }
    if (
      id.startsWith("owner-reject-continue-") ||
      id.startsWith("owner-reject-done-")
    ) {
      step = null;
    }
  }
  return step;
}

export function createOwnerReservationRejectFlowMessage(
  kind: OwnerReservationRejectFlowKind,
  input: {
    nickname: string;
    spaceName: string;
    dateKey: string;
    time: string;
    reason?: OwnerReservationRejectReason | null;
  },
): ChatMessage {
  const reason = input.reason ?? "other";
  const text =
    kind === "ask"
      ? reservationOwnerRejectAskText(
          input.nickname,
          input.spaceName,
          input.dateKey,
          input.time,
        )
      : kind === "continue"
        ? reservationCancelContinueText(input.nickname, input.spaceName)
        : kind === "reason_ask"
          ? reservationOwnerRejectReasonAskText(input.spaceName)
          : kind === "final_ask"
            ? reservationOwnerRejectFinalAskText(reason)
            : reservationOwnerRejectDoneText(
                input.nickname,
                input.spaceName,
                input.dateKey,
                reason,
              );
  const idSuffix =
    kind === "final_ask" || kind === "done"
      ? `${kind}-${reason}`
      : kind;
  return {
    id: `owner-reject-${idSuffix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: "system",
    text,
    createdAt: new Date(),
  };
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

/** Heading on the owner-approved confirmation card. */
export const RESERVATION_CONFIRMED_SUMMARY_TITLE =
  "예약 내용을 확인하세요.";

/** Chat-list preview when the last row is a confirmed summary card. */
export const RESERVATION_CONFIRMED_SUMMARY_PREVIEW =
  "아래의 예약이 확정되었습니다.";

/** CTA on the final reservation summary card. */
export const RESERVATION_REQUEST_BUTTON_LABEL = "예약 요청하기";

/** Disabled CTA label after the guest has submitted the request. */
export const RESERVATION_REQUEST_DONE_BUTTON_LABEL = "예약 요청 완료";

/** Disabled footer label on the confirmed reservation card. */
export const RESERVATION_CONFIRMED_SUMMARY_FOOTER_LABEL = "확정 예약 정보";

/** Guest-facing copy when reservation request submit fails. */
export const RESERVATION_REQUEST_SUBMIT_ERROR =
  "예약 요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** Owner preset while a submitted reservation request is still pending. */
export const RESERVATION_OWNER_REJECT_BUTTON_LABEL = "예약 거절하기";
/** In-chat proceed under reject-ask (reason picker next). */
export const RESERVATION_OWNER_REJECT_PROCEED_BUTTON_LABEL = "예약 거절";

/** Owner preset while a submitted reservation request is still pending. */
export const RESERVATION_OWNER_APPROVE_BUTTON_LABEL = "예약 승인하기";

/** Owner composer while idle / session ended — waiting for a new guest request. */
export const RESERVATION_OWNER_WAITING_INPUT_PLACEHOLDER =
  "예약 신청 기다리는 중";

/** Guest composer while the request is submitted and awaiting owner decision. */
/** @deprecated Pending wait UI uses cancel CTA; kept for older copy references. */
export const RESERVATION_GUEST_WAITING_INPUT_PLACEHOLDER = "응답 대기중";

/** Owner composer while the reject wizard is in progress. */
export const RESERVATION_OWNER_REJECT_INPUT_PLACEHOLDER = "예약 거절 진행중";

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
  /** Unread peer request/message for the viewer (pre-approve “새 예약”). */
  hasUnread?: boolean;
  /**
   * Unread after owner approve (confirmed system card + peer free-text),
   * including after the reservation session ends → “새 메세지”.
   */
  hasUnreadMessaging?: boolean;
  /** Submitted request still awaiting owner approve/reject. */
  isPendingDecision?: boolean;
  /** Owner/supervisor “관리자 예약 등록” thread — show 관리자예약 chip. */
  adminRegistered?: boolean;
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
    const aUnread = a.hasUnread || a.hasUnreadMessaging ? 1 : 0;
    const bUnread = b.hasUnread || b.hasUnreadMessaging ? 1 : 0;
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

/** Dashboard/list preview for a chat message (handles card-only system rows). */
export function reservationChatPreviewFromMessage(message: {
  text?: string | null;
  showReservationSummary?: boolean;
  showReservationConfirmedSummary?: boolean;
}): string {
  if (message.showReservationConfirmedSummary) {
    return RESERVATION_CONFIRMED_SUMMARY_PREVIEW;
  }
  if (message.showReservationSummary) {
    return RESERVATION_SUMMARY_TITLE;
  }
  return reservationChatPreviewFromText(
    typeof message.text === "string" ? message.text : "",
  );
}

/** Dashboard preview prefix for unread chats (trailing space intentional). */
export const RESERVATION_CHAT_DASHBOARD_UNREAD_PREFIX = "새 예약 ";

/** Unread during post-approve free-text messaging window. */
export const RESERVATION_CHAT_DASHBOARD_NEW_MESSAGE_PREFIX = "새 메세지 ";

/** Dashboard preview prefix for read-but-pending chats. */
export const RESERVATION_CHAT_DASHBOARD_PENDING_PREFIX = "예약 진행중 ";

/**
 * Messaging-window unread → “새 메세지”; else request unread → “새 예약”;
 * else pending → “예약 진행중”.
 */
export function reservationChatDashboardPreviewPrefix(item: {
  hasUnread?: boolean;
  hasUnreadMessaging?: boolean;
  isPendingDecision?: boolean;
}): string | null {
  if (item.hasUnreadMessaging) {
    return RESERVATION_CHAT_DASHBOARD_NEW_MESSAGE_PREFIX;
  }
  if (item.hasUnread) {
    return RESERVATION_CHAT_DASHBOARD_UNREAD_PREFIX;
  }
  if (item.isPendingDecision) {
    return RESERVATION_CHAT_DASHBOARD_PENDING_PREFIX;
  }
  return null;
}

type ReservationMessagingUnreadMessage = {
  id?: string;
  role: string;
  createdAt: string;
  text?: string;
  showReservationConfirmedSummary?: boolean;
};

export type ReservationMessagingUnreadEvent = {
  /** Confirmed card, peer free-text, day-morning, or guest cancel-flow system. */
  kind: "confirmed" | "peer" | "day_morning" | "cancel_flow" | "visit_review";
  createdAt: string;
};

/**
 * Unread events for list/header “새 메세지”.
 * - Guest cancel-flow system rows count even after cancel resets approval.
 * - After approve: confirmed card, day-morning, and peer free-text also count.
 */
function latestReservationMessageCreatedMs(
  messages: ReadonlyArray<{ createdAt: string }>,
): number {
  let latest = 0;
  for (const message of messages) {
    const createdMs = Date.parse(message.createdAt);
    if (Number.isFinite(createdMs) && createdMs > latest) {
      latest = createdMs;
    }
  }
  return latest;
}

/**
 * Read watermark for unread checks. Wall-clock mark-read can sit ahead of the
 * tip; clamp to the latest row so the next peer/system message still alarms.
 */
export function reservationUnreadFloorMs(
  lastReadAt: string | null | undefined,
  messages: ReadonlyArray<{ createdAt: string }>,
): number {
  const parsed = lastReadAt ? Date.parse(lastReadAt) : 0;
  const readFloor = Number.isFinite(parsed) ? parsed : 0;
  const latestMs = latestReservationMessageCreatedMs(messages);
  if (latestMs <= 0) {
    return readFloor;
  }
  return Math.min(readFloor, latestMs);
}

export function listUnreadReservationMessagingEvents(input: {
  messages: ReservationMessagingUnreadMessage[];
  peerRole: "guest" | "restaurant";
  lastReadAt: string | null;
  ownerDecision?: "approved" | "rejected" | null;
}): ReservationMessagingUnreadEvent[] {
  const floor = reservationUnreadFloorMs(input.lastReadAt, input.messages);
  const events: ReservationMessagingUnreadEvent[] = [];

  for (const message of input.messages) {
    const createdMs = Date.parse(message.createdAt);
    if (!Number.isFinite(createdMs) || createdMs <= floor) {
      continue;
    }
    // Approve-failure dual rows: count only the copy meant for this viewer.
    // (Unread helpers often pass unfiltered Redis messages.)
    // Guest checks use peerRole "restaurant"; owner checks use peerRole "guest".
    if (isApproveFailureGuestMessageId(message.id)) {
      if (input.peerRole === "restaurant") {
        events.push({ kind: "cancel_flow", createdAt: message.createdAt });
      }
      continue;
    }
    if (isApproveFailureStoreMessageId(message.id)) {
      if (input.peerRole === "guest") {
        events.push({ kind: "cancel_flow", createdAt: message.createdAt });
      }
      continue;
    }
    // Only final cancel/reject-done is shared — mid-wizard stays private.
    if (isReservationCancelOrRejectDoneMessageId(message.id)) {
      events.push({ kind: "cancel_flow", createdAt: message.createdAt });
    }
  }

  if (input.ownerDecision !== "approved") {
    return events;
  }

  const confirmedIndex = input.messages.findIndex(
    (message) => message.showReservationConfirmedSummary,
  );
  const periodMessages =
    confirmedIndex >= 0 ? input.messages.slice(confirmedIndex) : input.messages;

  for (const message of periodMessages) {
    const createdMs = Date.parse(message.createdAt);
    if (!Number.isFinite(createdMs) || createdMs <= floor) {
      continue;
    }
    // Club cancel-sync failure notice while booking stays approved.
    if (isCancelSyncFailureMessageId(message.id)) {
      events.push({ kind: "cancel_flow", createdAt: message.createdAt });
      continue;
    }
    // Already counted above (done) or private mid-wizard — skip.
    if (
      isGuestReservationCancelFlowMessageId(message.id) ||
      isOwnerReservationRejectFlowMessageId(message.id) ||
      isApproveFailureSystemMessageId(message.id)
    ) {
      continue;
    }
    if (message.showReservationConfirmedSummary) {
      events.push({ kind: "confirmed", createdAt: message.createdAt });
      continue;
    }
    if (isReservationDayMorningMessageId(message.id)) {
      events.push({ kind: "day_morning", createdAt: message.createdAt });
      continue;
    }
    // 방문 평가: owner-only. Prompt alarms the owner (peerRole "guest");
    // the owner's own reply row never does.
    if (isVisitReviewMessageId(message.id)) {
      if (
        input.peerRole === "guest" &&
        isVisitReviewPromptMessageId(message.id)
      ) {
        events.push({ kind: "visit_review", createdAt: message.createdAt });
      }
      continue;
    }
    // Guest visit-outcome notice: alarm the guest (peerRole "restaurant").
    if (isVisitGuestNoticeMessageId(message.id)) {
      if (input.peerRole === "restaurant") {
        events.push({ kind: "peer", createdAt: message.createdAt });
      }
      continue;
    }
    if (message.role !== input.peerRole) {
      continue;
    }
    if (typeof message.text === "string" && !message.text.trim()) {
      continue;
    }
    events.push({ kind: "peer", createdAt: message.createdAt });
  }
  return events;
}

/** True when listUnreadReservationMessagingEvents is non-empty. */
export function hasUnreadReservationMessaging(input: {
  messages: ReservationMessagingUnreadMessage[];
  peerRole: "guest" | "restaurant";
  lastReadAt: string | null;
  ownerDecision?: "approved" | "rejected" | null;
}): boolean {
  return listUnreadReservationMessagingEvents(input).length > 0;
}

/** @deprecated Use hasUnreadReservationMessaging (includes post-session unread). */
export function hasUnreadInActiveReservationMessaging(input: {
  messages: ReservationMessagingUnreadMessage[];
  peerRole: "guest" | "restaurant";
  lastReadAt: string | null;
  ownerDecision?: "approved" | "rejected" | null;
  selectedDate?: string | null;
  selectedTime?: string | null;
  sessionEndedAt?: Date | string | null;
  now?: Date;
}): boolean {
  return hasUnreadReservationMessaging(input);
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
  options?: { omitContactPhone?: boolean },
): string[] {
  const name = fields.nickname.trim() || "회원";
  const lines = [
    `· 매장명: ${fields.spaceName}`,
    `· 날짜: ${formatReservationSummaryDate(fields.dateKey)}`,
    `· 시간: ${fields.time}`,
    `· 예약자: ${name}`,
    `· 인원: ${fields.partySize} 명`,
  ];
  if (!options?.omitContactPhone) {
    lines.push(`· 연락처: ${fields.contactPhone}`);
  }
  return lines;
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

function createChatMessageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createGuestMessage(text: string): ChatMessage {
  return {
    id: createChatMessageId("guest"),
    role: "guest",
    text,
    createdAt: new Date(),
  };
}

type ChatMessageFlowSortable = {
  id: string;
  createdAt: Date | string;
  showDatePicker?: boolean;
  showContactForm?: boolean;
  showReservationSummary?: boolean;
  showReservationConfirmedSummary?: boolean;
};

/**
 * Same-ms tie-break for reservation flow widgets.
 * Id localeCompare puts `reservation-contact-` before `reservation-proceed-`,
 * which flips the “아래에서 연락처 입력” prompt above the form.
 */
function chatMessageFlowRank(message: ChatMessageFlowSortable): number {
  if (message.showDatePicker || message.id.startsWith("reservation-start-")) {
    return 10;
  }
  if (message.id.startsWith("reservation-proceed-")) {
    return 20;
  }
  if (
    message.showContactForm ||
    message.id.startsWith("reservation-contact-")
  ) {
    return 30;
  }
  if (
    message.showReservationSummary ||
    message.id.startsWith("reservation-summary-")
  ) {
    return 40;
  }
  if (
    message.showReservationConfirmedSummary ||
    message.id.startsWith("reservation-confirmed-")
  ) {
    return 50;
  }
  if (message.id.startsWith("reservation-free-chat-")) {
    return 60;
  }
  if (message.id.startsWith("reservation-sent-")) {
    return 70;
  }
  return 100;
}

function chatMessageCreatedMs(createdAt: Date | string): number {
  if (createdAt instanceof Date) {
    return createdAt.getTime();
  }
  const parsed = Date.parse(createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Stable chronological order: createdAt, flow rank, then id (same-ms ties). */
export function compareChatMessageRowsByTime(
  a: ChatMessageFlowSortable,
  b: ChatMessageFlowSortable,
): number {
  const delta = chatMessageCreatedMs(a.createdAt) - chatMessageCreatedMs(b.createdAt);
  if (delta !== 0) {
    return delta;
  }
  const rankDelta = chatMessageFlowRank(a) - chatMessageFlowRank(b);
  if (rankDelta !== 0) {
    return rankDelta;
  }
  return a.id.localeCompare(b.id);
}

/** Date-typed chat rows — same rules as {@link compareChatMessageRowsByTime}. */
export function compareChatMessagesByTime(
  a: ChatMessage,
  b: ChatMessage,
): number {
  return compareChatMessageRowsByTime(a, b);
}

/**
 * Merge local + server chat rows by id.
 * Local wins on the same id (protects in-flight optimistic sends);
 * remote-only rows are appended. Result is oldest → newest.
 */
export function mergeChatMessagesById(
  local: ChatMessage[],
  remote: ChatMessage[],
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const message of local) {
    byId.set(message.id, message);
  }
  for (const message of remote) {
    const existing = byId.get(message.id);
    if (!existing) {
      byId.set(message.id, message);
      continue;
    }
    // Local keeps text/role for in-flight sends; adopt remote card flags +
    // snapshot so cancel-done archival and stamps land while the chat is open.
    byId.set(message.id, {
      ...existing,
      reservationSummary:
        existing.reservationSummary ?? message.reservationSummary,
      showDatePicker: message.showDatePicker,
      showContactForm: message.showContactForm,
      showReservationSummary: message.showReservationSummary,
      showReservationConfirmedSummary: message.showReservationConfirmedSummary,
    });
  }
  return [...byId.values()].sort(compareChatMessagesByTime);
}

export function createRestaurantMessage(text: string): ChatMessage {
  return {
    id: createChatMessageId("restaurant"),
    role: "restaurant",
    text,
    createdAt: new Date(),
  };
}

/**
 * Reserved slot start in Asia/Seoul (product TZ).
 * Session messaging closes at this instant (end = immediately after start).
 */
export function reservationSlotStartsAt(
  dateKey: string,
  time: string,
): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
    return null;
  }
  if (!/^\d{2}:\d{2}$/.test(time.trim())) {
    return null;
  }
  const date = new Date(`${dateKey.trim()}T${time.trim()}:00+09:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Free-chat grace window after the reserved slot start (3 hours). */
export const RESERVATION_FREE_CHAT_POST_SLOT_MS = 3 * 60 * 60 * 1000;

/**
 * First reservation-session end = reserved slot start + 3h (messaging stops then).
 * Returns existing sessionEndedAt, or slot start + 3h once that time has passed.
 */
export function resolveReservationSessionEndedAt(input: {
  ownerDecision?: "approved" | "rejected" | null;
  selectedDate: string | null;
  selectedTime: string | null;
  sessionEndedAt?: Date | string | null;
  now?: Date;
}): Date | null {
  if (input.sessionEndedAt) {
    const endedAt =
      input.sessionEndedAt instanceof Date
        ? input.sessionEndedAt
        : new Date(input.sessionEndedAt);
    if (!Number.isNaN(endedAt.getTime())) {
      return endedAt;
    }
  }
  if (input.ownerDecision !== "approved") {
    return null;
  }
  if (!input.selectedDate || !input.selectedTime) {
    return null;
  }
  const slotStart = reservationSlotStartsAt(
    input.selectedDate,
    input.selectedTime,
  );
  if (!slotStart) {
    return null;
  }
  const freeChatEndsAt = new Date(
    slotStart.getTime() + RESERVATION_FREE_CHAT_POST_SLOT_MS,
  );
  const now = input.now ?? new Date();
  if (now.getTime() >= freeChatEndsAt.getTime()) {
    return freeChatEndsAt;
  }
  return null;
}

/**
 * Countdown label (`자유대화종료 hh:mm:ss`) shown beside the reservation date chip
 * from the reserved slot start until slot start + 3h. Returns null outside that window.
 */
export function formatFreeChatCountdownLabel(input: {
  ownerDecision?: "approved" | "rejected" | null;
  selectedDate: string | null;
  selectedTime: string | null;
  sessionEndedAt?: Date | string | null;
  now?: Date;
}): string | null {
  if (input.ownerDecision !== "approved" || input.sessionEndedAt) {
    return null;
  }
  if (!input.selectedDate || !input.selectedTime) {
    return null;
  }
  const slotStart = reservationSlotStartsAt(
    input.selectedDate,
    input.selectedTime,
  );
  if (!slotStart) {
    return null;
  }
  const nowMs = (input.now ?? new Date()).getTime();
  const startMs = slotStart.getTime();
  const endMs = startMs + RESERVATION_FREE_CHAT_POST_SLOT_MS;
  if (nowMs < startMs || nowMs >= endMs) {
    return null;
  }
  const remainingSec = Math.max(1, Math.ceil((endMs - nowMs) / 1000));
  const hh = String(Math.floor(remainingSec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((remainingSec % 3600) / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");
  return `자유대화종료 ${hh}:${mm}:${ss}`;
}

/** Free-text chat after owner approve, until reserved slot start + 3h. */
export function isReservationMessagingOpen(input: {
  ownerDecision?: "approved" | "rejected" | null;
  selectedDate: string | null;
  selectedTime: string | null;
  sessionEndedAt?: Date | string | null;
  now?: Date;
}): boolean {
  if (input.ownerDecision !== "approved") {
    return false;
  }
  const endedAt = resolveReservationSessionEndedAt(input);
  if (endedAt) {
    return false;
  }
  if (!input.selectedDate || !input.selectedTime) {
    return false;
  }
  return reservationSlotStartsAt(input.selectedDate, input.selectedTime) != null;
}

export function speakerLabelFor(
  role: ChatRole,
  spaceName: string,
  guestNickname = "",
  restaurantSender?: RestaurantSenderRole,
): string | null {
  if (role === "system") {
    return SYSTEM_SPEAKER;
  }
  if (role === "restaurant") {
    const base = spaceName.trim() || "매장";
    const suffix = restaurantSender === "manager" ? "manager" : "owner";
    return `${base} - ${suffix}`;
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
  restaurantSender?: RestaurantSenderRole,
  viewerOperatorRole?: RestaurantSenderRole,
): boolean {
  if (role === "system") {
    return false;
  }
  if (viewingAsOwner) {
    if (role !== "restaurant") {
      return false;
    }
    // Owner and 책임자 are different people: align by speaker, not by role.
    if (viewerOperatorRole) {
      return (restaurantSender ?? "owner") === viewerOperatorRole;
    }
    return true;
  }
  return role === "guest";
}
