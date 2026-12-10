/**
 * Post-visit review (방문 평가) — owner-only prompt/reply + guest notice.
 * Keep free of React/Next/DOM and of imports from `reservation-chat`
 * (that module imports id helpers from here).
 *
 * Flow: slot start + 1h → system prompt for the store owner with 3 buttons.
 * Tapping one appends a reply row; the reply id carries the saved choice:
 *   visit-review-reply:{slotKey}:{best|so_so|no_show}
 * Outcomes: best / so_so → "completed", no_show → "no_show"
 * (both feed the guest↔space loyalty index).
 * Same moment → guest-visible system notice (owner does not see it):
 *   visit-guest-notice:{slotKey}:{completed|no_show}
 */

export type VisitReviewChoice = "best" | "so_so" | "no_show";
export type VisitReviewOutcome = "completed" | "no_show";

/** Prompt is sent this long after the reserved slot start (Asia/Seoul). */
export const VISIT_REVIEW_DELAY_MS = 60 * 60 * 1000;

export const VISIT_REVIEW_CHOICES: ReadonlyArray<{
  id: VisitReviewChoice;
  label: string;
}> = [
  { id: "best", label: "단골 최고!" },
  { id: "so_so", label: "보통" },
  { id: "no_show", label: "노쇼 -_-" },
];

const REVIEW_PREFIX = "visit-review:";
const REPLY_PREFIX = "visit-review-reply:";
const GUEST_NOTICE_PREFIX = "visit-guest-notice:";

const CHOICE_SET: ReadonlySet<string> = new Set(
  VISIT_REVIEW_CHOICES.map((row) => row.id),
);

/** Guest chat copy after the owner finishes 방문 평가. */
export const VISIT_GUEST_NOTICE_COMPLETED_TEXT =
  "맛있는 시간 되셨나요? 또 뵙겠습니다. 감사합니다!";

export const VISIT_GUEST_NOTICE_NO_SHOW_TEXT =
  "예약 방문이 정상적으로 완료되지 않았습니다. 참고 부탁드립니다.";

export function parseVisitReviewChoice(
  value: unknown,
): VisitReviewChoice | null {
  return typeof value === "string" && CHOICE_SET.has(value)
    ? (value as VisitReviewChoice)
    : null;
}

/** `YYYY-MM-DDTHH:mm` — stable per reserved slot. */
export function visitReviewSlotKey(dateKey: string, time: string): string {
  return `${dateKey.trim()}T${time.trim()}`;
}

export function visitReviewMessageId(slotKey: string): string {
  return `${REVIEW_PREFIX}${slotKey}`;
}

export function visitReviewReplyMessageId(
  slotKey: string,
  choice: VisitReviewChoice,
): string {
  return `${REPLY_PREFIX}${slotKey}:${choice}`;
}

export function isVisitReviewPromptMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(REVIEW_PREFIX);
}

export function isVisitReviewReplyMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(REPLY_PREFIX);
}

/** Prompt or reply row — owner-only (guest never sees either). */
export function isVisitReviewMessageId(
  id: string | null | undefined,
): boolean {
  return isVisitReviewPromptMessageId(id) || isVisitReviewReplyMessageId(id);
}

export function visitGuestNoticeMessageId(
  slotKey: string,
  outcome: VisitReviewOutcome,
): string {
  return `${GUEST_NOTICE_PREFIX}${slotKey}:${outcome}`;
}

export function isVisitGuestNoticeMessageId(
  id: string | null | undefined,
): boolean {
  return typeof id === "string" && id.startsWith(GUEST_NOTICE_PREFIX);
}

export function parseVisitGuestNoticeId(
  id: string | null | undefined,
): { slotKey: string; outcome: VisitReviewOutcome } | null {
  if (!isVisitGuestNoticeMessageId(id)) {
    return null;
  }
  const rest = (id as string).slice(GUEST_NOTICE_PREFIX.length);
  const split = rest.lastIndexOf(":");
  if (split <= 0) {
    return null;
  }
  const outcomeRaw = rest.slice(split + 1);
  const outcome: VisitReviewOutcome | null =
    outcomeRaw === "completed" || outcomeRaw === "no_show" ? outcomeRaw : null;
  const slotKey = rest.slice(0, split);
  if (!outcome || !slotKey) {
    return null;
  }
  return { slotKey, outcome };
}

export function visitGuestNoticeText(outcome: VisitReviewOutcome): string {
  return outcome === "no_show"
    ? VISIT_GUEST_NOTICE_NO_SHOW_TEXT
    : VISIT_GUEST_NOTICE_COMPLETED_TEXT;
}

export type MissingVisitGuestNotice = {
  slotKey: string;
  outcome: VisitReviewOutcome;
  /** ISO stamp to place the notice just after the owner reply when possible. */
  createdAt: string;
};

/**
 * Outcomes that already finished (reply and/or visitOutcomes) but still lack a
 * guest-visible notice — used to backfill historical threads.
 */
export function listMissingVisitGuestNotices(
  messages: ReadonlyArray<{ id: string; createdAt: string }>,
  visitOutcomes?: Record<string, VisitReviewOutcome> | null,
): MissingVisitGuestNotice[] {
  const outcomeBySlot = new Map<string, VisitReviewOutcome>();
  const replyAtBySlot = new Map<string, number>();

  if (visitOutcomes) {
    for (const [slotKey, outcome] of Object.entries(visitOutcomes)) {
      if (
        slotKey &&
        (outcome === "completed" || outcome === "no_show")
      ) {
        outcomeBySlot.set(slotKey, outcome);
      }
    }
  }

  for (const message of messages) {
    const parsed = parseVisitReviewReplyId(message.id);
    if (!parsed) {
      continue;
    }
    outcomeBySlot.set(
      parsed.slotKey,
      visitReviewOutcomeForChoice(parsed.choice),
    );
    const ms = Date.parse(message.createdAt);
    if (Number.isFinite(ms)) {
      replyAtBySlot.set(parsed.slotKey, ms);
    }
  }

  const noticedSlots = new Set<string>();
  for (const message of messages) {
    const notice = parseVisitGuestNoticeId(message.id);
    if (notice) {
      noticedSlots.add(notice.slotKey);
    }
  }

  const missing: MissingVisitGuestNotice[] = [];
  for (const [slotKey, outcome] of outcomeBySlot) {
    if (noticedSlots.has(slotKey)) {
      continue;
    }
    const replyMs = replyAtBySlot.get(slotKey);
    const createdAt =
      replyMs != null
        ? new Date(replyMs + 1).toISOString()
        : new Date().toISOString();
    missing.push({ slotKey, outcome, createdAt });
  }
  return missing;
}

export function slotKeyFromVisitReviewPromptId(
  id: string | null | undefined,
): string | null {
  if (!isVisitReviewPromptMessageId(id)) {
    return null;
  }
  const key = (id as string).slice(REVIEW_PREFIX.length);
  return key || null;
}

export function parseVisitReviewReplyId(
  id: string | null | undefined,
): { slotKey: string; choice: VisitReviewChoice } | null {
  if (!isVisitReviewReplyMessageId(id)) {
    return null;
  }
  const rest = (id as string).slice(REPLY_PREFIX.length);
  const split = rest.lastIndexOf(":");
  if (split <= 0) {
    return null;
  }
  const choice = parseVisitReviewChoice(rest.slice(split + 1));
  const slotKey = rest.slice(0, split);
  if (!choice || !slotKey) {
    return null;
  }
  return { slotKey, choice };
}

export function visitReviewOutcomeForChoice(
  choice: VisitReviewChoice,
): VisitReviewOutcome {
  return choice === "no_show" ? "no_show" : "completed";
}

export function visitReviewPromptText(nickname: string): string {
  const name = nickname.trim() || "회원";
  return `${name} 님의 방문은 어떠셨나요?`;
}

export function visitReviewReplyText(
  choice: VisitReviewChoice,
  nickname: string,
): string {
  const name = nickname.trim() || "회원";
  if (choice === "best") {
    return "멋지네요! 앞으로도 좋은 관계 유지하시길 바랄게요. 손님 잘 챙겨주셔서 감사합니다.";
  }
  if (choice === "so_so") {
    return "그러셨군요. 오늘은 조금 아쉽지만 다음의 더 좋은 만남을 기대해보아요. 고맙습니다.";
  }
  return `음... 무슨 상황이었을까요. ${name} 님께도 내용 전달하겠습니다. 고생하셨습니다.`;
}

/** Reserved slot start (Asia/Seoul) in ms, or null when malformed. */
export function visitReviewSlotStartMs(
  dateKey: string | null | undefined,
  time: string | null | undefined,
): number | null {
  const d = typeof dateKey === "string" ? dateKey.trim() : "";
  const t = typeof time === "string" ? time.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(t)) {
    return null;
  }
  const ms = new Date(`${d}T${t}:00+09:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Instant (ms) the review prompt becomes due: next day 10:00 (Asia/Seoul). */
export function visitReviewDueAtMs(
  dateKey: string | null | undefined,
  time: string | null | undefined,
): number | null {
  if (visitReviewSlotStartMs(dateKey, time) == null) {
    return null;
  }
  const [y, m, d] = (dateKey as string).trim().split("-").map(Number);
  const nextDayUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = nextDayUtc.getUTCFullYear();
  const nm = String(nextDayUtc.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(nextDayUtc.getUTCDate()).padStart(2, "0");
  const due = new Date(`${ny}-${nm}-${nd}T10:00:00+09:00`).getTime();
  return Number.isNaN(due) ? null : due;
}

export function isVisitReviewDue(
  dateKey: string | null | undefined,
  time: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const due = visitReviewDueAtMs(dateKey, time);
  return due != null && now.getTime() >= due;
}

/**
 * Saved review choice for a slot (from the reply row id), or null when the
 * owner has not answered yet.
 */
export function findVisitReviewChoice(
  messages: ReadonlyArray<{ id: string }>,
  slotKey: string,
): VisitReviewChoice | null {
  for (const message of messages) {
    const parsed = parseVisitReviewReplyId(message.id);
    if (parsed && parsed.slotKey === slotKey) {
      return parsed.choice;
    }
  }
  return null;
}
