/**
 * Catchtable Kakao notice → RSVD admin-reservation draft.
 * Rule-first parse; AI only fills gaps. Keep free of React/Next/DOM.
 */

import { normalizePhone, isValidPhone } from "./auth.ts";

export const CATCHTABLE_NICKNAME_SUFFIX = " | 캐치테이블";

export const CATCHTABLE_BUTTON_LABEL = "캐치테이블";
export const CATCHTABLE_DIRECT_REGISTER_BUTTON = "직접등록";
export const CATCHTABLE_PASTE_PROMPT =
  "캐치테이블 수신 메세지를 입력하세요.";
export const CATCHTABLE_ANALYZE_BUTTON = "메세지 분석";
export const CATCHTABLE_REGISTER_CONFIRM_BUTTON = "등록 확정";
export const CATCHTABLE_CANCEL_CONFIRM_BUTTON = "취소 확정";
/** Dismiss Catchtable cancel confirm without cancelling the reservation. */
export const CATCHTABLE_CANCEL_DISMISS_BUTTON = "닫기";
export const CATCHTABLE_PARSE_FAIL_TEXT =
  "캐치테이블 예약 데이터 추출에 실패하였습니다.";
export const CATCHTABLE_STORE_CHECK_TITLE = "매장 확인 필요";
export const CATCHTABLE_STORE_CHECK_DISMISS_BUTTON = "닫기";
export const CATCHTABLE_STORE_MISMATCH_SELECTED_PREFIX = "현재 선택 매장은 ";
export const CATCHTABLE_STORE_MISMATCH_MESSAGE_PREFIX =
  ", 캐치테이블 메세지의 예약 매장은 ";
export const CATCHTABLE_STORE_MISMATCH_SUFFIX =
  "입니다. 확인 후 다시 진행해 주세요.";
export const CATCHTABLE_PROCESS_ERROR_TEXT =
  "캐치테이블 예약 메세지 처리 중 오류가 발생하였습니다. 잠시 후 다시 시도해주세요.";
export const CATCHTABLE_REGISTER_DONE_TEXT =
  "위의 캐치테이블 예약 등록이 완료되었습니다.";
export const CATCHTABLE_CANCEL_DONE_TEXT =
  "위의 캐치테이블 예약 취소가 완료되었습니다.";
export const CATCHTABLE_CANCEL_PICK_PROMPT =
  "취소할 예약을 선택해 주세요.";
export const CATCHTABLE_CANCEL_NONE_TEXT =
  "취소할 캐치테이블 예약을 찾지 못했습니다.";

/** True only after Catchtable cancel actually cleared the approved booking. */
export function isCatchtableCancelCompleted(record: {
  ownerDecision?: string | null;
  thread?: { ownerDecision?: string | null };
}): boolean {
  return (
    record.ownerDecision !== "approved" &&
    record.thread?.ownerDecision !== "approved"
  );
}

/** Chat system row after Catchtable admin-register confirm. */
export const CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT =
  "본 신규 예약 건은 관리자의 요청으로 캐치테이블 메세지 분석을 통해 등록되었습니다. rsvd 에서 확인 가능합니다. 참고로 캐치테이블 플랫폼에서의 예약 현황 관리와는 무관합니다.";

/** Prior register disclaimer still stored on existing chat rows. */
export const CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT_LEGACY =
  "본 신규 예약 건은 캐치테이블 메세지 분석을 통해 등록된 내역으로서 rsvd. 내에서 해당 예약이 등록됩니다. 캐치테이블 플랫폼의 내역 관리와는 무관합니다.";

/** Chat system row after Catchtable admin-reservation cancel (chip or CT cancel). */
export const CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT =
  "본 취소 예약 건은 캐치테이블 메세지 분석을 통해 등록된 내역으로서 rsvd. 내에서 해당 예약이 취소됩니다. 캐치테이블 플랫폼의 내역 관리와는 무관합니다.";

export function createCatchtableRegisterDisclaimerMessageId(): string {
  return `catchtable-register-disclaimer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createCatchtableCancelDisclaimerMessageId(): string {
  return `catchtable-cancel-disclaimer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const CATCHTABLE_LEAD_EXCEPTION_CANCEL_BUTTON = "취소";
export const CATCHTABLE_LEAD_EXCEPTION_PROCEED_BUTTON = "예외 등록";

export function formatCatchtableSlotBlockedText(reason: string): string {
  const detail = reason.trim() || "예약 불가";
  return `${detail}의 이유로 예약 진행이 불가합니다.`;
}

/** Calendar-day gap: reservation date − today (0 = today). */
export function catchtableDaysAhead(
  dateKey: string,
  todayKey: string,
): number | null {
  const date = dateKey.trim();
  const today = todayKey.trim();
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(today)
  ) {
    return null;
  }
  const dateMs = Date.parse(`${date}T12:00:00+09:00`);
  const todayMs = Date.parse(`${today}T12:00:00+09:00`);
  if (!Number.isFinite(dateMs) || !Number.isFinite(todayMs)) {
    return null;
  }
  return Math.round((dateMs - todayMs) / 86_400_000);
}

/**
 * n in “…정책보다 n일 빠른 예약”: policyDays − (예약일 − 오늘).
 * Null when not actually earlier than the policy window.
 */
export function catchtableLeadDaysEarlyBy(
  policyDays: number,
  dateKey: string,
  todayKey: string,
): number | null {
  const policy = Math.max(0, Math.floor(Number(policyDays) || 0));
  const ahead = catchtableDaysAhead(dateKey, todayKey);
  if (ahead == null || ahead < 0) {
    return null;
  }
  const earlyBy = policy - ahead;
  return earlyBy >= 1 ? earlyBy : null;
}

export function formatCatchtableLeadDayExceptionPrompt(input: {
  spaceName: string;
  earlyByDays: number;
}): string {
  const store = input.spaceName.trim() || "매장";
  const n = Math.max(1, Math.floor(Number(input.earlyByDays) || 1));
  return `본 캐치테이블 예약은 ${store}의 예약 여유일 정책보다 ${n}일 빠른 예약입니다. 그래도 rsvd. 예약 등록을 진행할까요?`;
}

/** Short reason fragments for `formatCatchtableSlotBlockedText`. */
export type CatchtableSlotBlockReason =
  | "party"
  | "too_soon"
  | "lead_days"
  | "sold_out"
  | "unavailable";

export function catchtableSlotBlockReasonLabel(
  reason: CatchtableSlotBlockReason,
): string {
  switch (reason) {
    case "party":
      return "인원 조건 불일치";
    case "too_soon":
      return "예약 마감 임박";
    case "lead_days":
      return "예약 여유일 부족";
    case "sold_out":
      return "해당 시간 마감";
    case "unavailable":
    default:
      return "예약 가능 일정 아님";
  }
}

/** Merge rule draft with AI draft — prefer complete fields from either. */
export function mergeCatchtableDrafts(
  rule: CatchtableReservationDraft,
  ai: CatchtableReservationDraft | null,
): CatchtableReservationDraft {
  if (!ai) {
    return rule;
  }
  return {
    kind: rule.kind || ai.kind,
    dateKey: rule.dateKey || ai.dateKey,
    time: rule.time || ai.time,
    partySize: rule.partySize >= 1 ? rule.partySize : ai.partySize,
    guestName: rule.guestName || ai.guestName,
    guestNameTags: rule.guestNameTags || ai.guestNameTags,
    contactPhone: rule.contactPhone || ai.contactPhone,
    tableType: rule.tableType || ai.tableType,
    deposit: rule.deposit || ai.deposit,
    requestNote: rule.requestNote || ai.requestNote,
  };
}

export function isCatchtableDraftComplete(
  draft: CatchtableReservationDraft,
): boolean {
  return (
    Boolean(draft.dateKey) &&
    Boolean(draft.time) &&
    draft.partySize >= 1 &&
    Boolean(draft.guestName.trim()) &&
    isValidPhone(draft.contactPhone)
  );
}

export type CatchtableMessageKind = "create" | "cancel";

export type CatchtableReservationDraft = {
  kind: CatchtableMessageKind;
  dateKey: string;
  /** `HH:mm` 24h */
  time: string;
  partySize: number;
  /** Display name without `(…)` tags. */
  guestName: string;
  /** Text inside `(…)` after the name, if any. */
  guestNameTags: string;
  /** Digits-only phone. */
  contactPhone: string;
  tableType: string;
  deposit: string;
  requestNote: string;
};

export type CatchtableParseSuccess = {
  ok: true;
  draft: CatchtableReservationDraft;
  /** high = rule parse complete; low = needs AI or incomplete fields. */
  confidence: "high" | "low";
};

export type CatchtableParseFailure = {
  ok: false;
  reason: "unparseable";
};

export type CatchtableParseResult = CatchtableParseSuccess | CatchtableParseFailure;

/**
 * Display suffix helper only. Do **not** use for SMS / disclaimer / cancel
 * matching — use `isCatchtableRegisteredReservation` (strict flag).
 */
export function isCatchtableAdminNickname(
  nickname: string | null | undefined,
): boolean {
  const value = typeof nickname === "string" ? nickname : "";
  return value.includes(CATCHTABLE_NICKNAME_SUFFIX.trim()) ||
    /\|\s*캐치테이블\s*$/.test(value);
}

/** Strict Catchtable admin-register marker on the reservation record/thread. */
export function isCatchtableRegisteredReservation(record: {
  catchtableRegistered?: boolean;
  thread?: { catchtableRegistered?: boolean } | null;
}): boolean {
  return Boolean(
    record.catchtableRegistered || record.thread?.catchtableRegistered,
  );
}

/** Nickname shown on RSVD cards: `{name} | 캐치테이블` (max 40). */
export function formatCatchtableGuestNickname(guestName: string): string {
  const base = guestName.trim().replace(/\s+/g, " ");
  const suffix = CATCHTABLE_NICKNAME_SUFFIX;
  const maxBase = Math.max(1, 40 - suffix.length);
  return `${base.slice(0, maxBase)}${suffix}`;
}

/** Strip Catchtable suffix for admin-guest email key / phone identity. */
export function stripCatchtableNicknameSuffix(nickname: string): string {
  return nickname
    .replace(/\s*\|\s*캐치테이블\s*$/u, "")
    .trim()
    .replace(/\s+/g, " ");
}

function splitNameAndTags(raw: string): { name: string; tags: string } {
  const trimmed = raw.trim();
  const match = /^(.+?)\s*\((.+)\)\s*$/u.exec(trimmed);
  if (!match) {
    return { name: trimmed.replace(/\s+/g, " "), tags: "" };
  }
  return {
    name: (match[1] ?? "").trim().replace(/\s+/g, " "),
    tags: (match[2] ?? "").trim(),
  };
}

function parseKoreanDateToKey(raw: string): string | null {
  const match =
    /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(raw.trim());
  if (!match) {
    return null;
  }
  const y = match[1];
  const m = String(Number(match[2])).padStart(2, "0");
  const d = String(Number(match[3])).padStart(2, "0");
  const key = `${y}-${m}-${d}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

/** `오후 6:30` / `오전 11:00` / `18:30` → `HH:mm`. */
export function parseCatchtableTimeToHHmm(raw: string): string | null {
  const text = raw.trim();
  const ampm = /(오전|오후)\s*(\d{1,2})\s*:\s*(\d{2})/.exec(text);
  if (ampm) {
    let hour = Number(ampm[2]);
    const minute = ampm[3] ?? "00";
    if (!Number.isFinite(hour) || hour < 1 || hour > 12) {
      return null;
    }
    if (ampm[1] === "오전") {
      if (hour === 12) {
        hour = 0;
      }
    } else if (hour !== 12) {
      hour += 12;
    }
    return `${String(hour).padStart(2, "0")}:${minute}`;
  }
  const full = /(\d{1,2})\s*:\s*(\d{2})/.exec(text);
  if (!full) {
    return null;
  }
  const hour = Number(full[1]);
  const minute = full[2] ?? "00";
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) {
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

/**
 * Read `라벨 : 값` on a line. Leading bullets/punctuation (`*`, `-`, `•`, …)
 * are ignored — only the label matters.
 */
function fieldAfterLabel(body: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `(?:^|\\n)\\s*\\W*${escaped}\\s*:\\s*([^\\n]+)`,
    "u",
  );
  const match = re.exec(body);
  return (match?.[1] ?? "").trim();
}

/** True when a line starts another labeled field or a `[section]`. */
function isCatchtableFieldOrSectionLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) {
    return false;
  }
  if (/^\[/.test(trimmed)) {
    return true;
  }
  // Only known Catchtable field labels (ignore mid-sentence colons).
  return /^\W*(날짜|시간|인원|이름|연락처|테이블\s*타입|예약금|요청사항)\s*:/u.test(
    trimmed,
  );
}

/** Multi-line request note until next labeled field or `[section]`. */
function fieldRequestNote(body: string): string {
  const match = /(?:^|\n)\s*\W*요청사항\s*:\s*/u.exec(body);
  if (!match) {
    return "";
  }
  const after = body.slice(match.index + match[0].length);
  const lines: string[] = [];
  for (const line of after.split("\n")) {
    if (isCatchtableFieldOrSectionLine(line)) {
      break;
    }
    const trimmed = line.trim();
    if (trimmed) {
      lines.push(trimmed);
    } else if (lines.length > 0) {
      break;
    }
  }
  return lines.join("\n").trim();
}

function detectKind(message: string): CatchtableMessageKind | null {
  if (/\[예약\s*취소\s*안내\]/.test(message) || /예약이\s*취소되었습니다/.test(message)) {
    return "cancel";
  }
  if (
    /\[예약\s*접수\s*안내\]/.test(message) ||
    /새로운\s*예약이\s*접수되었습니다/.test(message)
  ) {
    return "create";
  }
  return null;
}

/**
 * Rule-based Catchtable notice parser.
 * Returns low confidence when kind is known but required fields are incomplete
 * (caller may try AI). Unparseable when kind cannot be detected.
 */
export function parseCatchtableMessage(raw: string): CatchtableParseResult {
  const message = raw.replace(/\r\n/g, "\n").trim();
  if (!message) {
    return { ok: false, reason: "unparseable" };
  }
  const kind = detectKind(message);
  if (!kind) {
    return { ok: false, reason: "unparseable" };
  }

  const dateRaw = fieldAfterLabel(message, "날짜");
  const timeRaw = fieldAfterLabel(message, "시간");
  const partyRaw = fieldAfterLabel(message, "인원");
  const nameRaw = fieldAfterLabel(message, "이름");
  const phoneRaw = fieldAfterLabel(message, "연락처");
  const tableType = fieldAfterLabel(message, "테이블 타입");
  const deposit = fieldAfterLabel(message, "예약금");
  const requestNote = fieldRequestNote(message);

  const dateKey = parseKoreanDateToKey(dateRaw);
  const time = parseCatchtableTimeToHHmm(timeRaw);
  const partySize = Math.floor(Number(partyRaw.replace(/[^\d]/g, "")) || 0);
  const { name: guestName, tags: guestNameTags } = splitNameAndTags(nameRaw);
  const contactPhone = normalizePhone(phoneRaw);

  const draft: CatchtableReservationDraft = {
    kind,
    dateKey: dateKey ?? "",
    time: time ?? "",
    partySize,
    guestName,
    guestNameTags,
    contactPhone,
    tableType,
    deposit,
    requestNote,
  };

  const complete =
    Boolean(dateKey) &&
    Boolean(time) &&
    partySize >= 1 &&
    Boolean(guestName) &&
    isValidPhone(contactPhone);

  return {
    ok: true,
    draft,
    confidence: complete ? "high" : "low",
  };
}

/** Normalize a partial AI JSON object into a draft, or null. */
export function draftFromCatchtableAiJson(
  raw: unknown,
  fallbackKind?: CatchtableMessageKind | null,
): CatchtableReservationDraft | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const row = raw as Record<string, unknown>;
  const kindRaw = typeof row.kind === "string" ? row.kind.trim() : "";
  const kind: CatchtableMessageKind | null =
    kindRaw === "create" || kindRaw === "cancel"
      ? kindRaw
      : fallbackKind ?? null;
  if (!kind) {
    return null;
  }
  const dateKey =
    typeof row.dateKey === "string"
      ? row.dateKey.trim()
      : typeof row.date === "string"
        ? parseKoreanDateToKey(row.date) ?? ""
        : "";
  const time =
    typeof row.time === "string"
      ? parseCatchtableTimeToHHmm(row.time) ??
        (/^\d{2}:\d{2}$/.test(row.time.trim()) ? row.time.trim() : "")
      : "";
  const partySize = Math.floor(Number(row.partySize) || 0);
  const nameSource =
    typeof row.guestName === "string"
      ? row.guestName
      : typeof row.name === "string"
        ? row.name
        : "";
  const { name: guestName, tags: parsedTags } = splitNameAndTags(nameSource);
  const guestNameTags =
    typeof row.guestNameTags === "string" && row.guestNameTags.trim()
      ? row.guestNameTags.trim()
      : parsedTags;
  const contactPhone = normalizePhone(
    typeof row.contactPhone === "string"
      ? row.contactPhone
      : typeof row.phone === "string"
        ? row.phone
        : "",
  );
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
    !/^\d{2}:\d{2}$/.test(time) ||
    partySize < 1 ||
    !guestName ||
    !isValidPhone(contactPhone)
  ) {
    return null;
  }
  return {
    kind,
    dateKey,
    time,
    partySize,
    guestName,
    guestNameTags,
    contactPhone,
    tableType:
      typeof row.tableType === "string" ? row.tableType.trim() : "",
    deposit: typeof row.deposit === "string" ? row.deposit.trim() : "",
    requestNote:
      typeof row.requestNote === "string" ? row.requestNote.trim() : "",
  };
}

/** Greeting store name from `{매장명} 담당자님`. Empty when unread. */
export function extractCatchtableStoreName(raw: string): string {
  const message = raw.replace(/\r\n/g, "\n").trim();
  if (!message) {
    return "";
  }
  const match = /(?:^|\n)\s*([^\n]+?)\s*담당자님/u.exec(message);
  const name = (match?.[1] ?? "").trim().replace(/\s+/g, " ");
  if (!name || /^\[/.test(name)) {
    return "";
  }
  return name;
}

export function normalizeCatchtableStoreName(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
}

export function storeNameFromCatchtableAiJson(raw: unknown): string {
  if (!raw || typeof raw !== "object") {
    return "";
  }
  return normalizeCatchtableStoreName(
    (raw as { storeName?: unknown }).storeName,
  );
}

/** Same key as RSVD store-name compare: strip whitespace + lowercase. */
function catchtableStoreNameCompareKey(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

/** Whitespace-insensitive exact match against the currently selected RSVD store. */
export function catchtableStoreNamesMatch(
  selectedStoreName: string,
  messageStoreName: string,
): boolean {
  const selected = catchtableStoreNameCompareKey(selectedStoreName);
  const fromMessage = catchtableStoreNameCompareKey(messageStoreName);
  return Boolean(selected && fromMessage && selected === fromMessage);
}

export function catchtableStoreMismatchNames(input: {
  selectedStoreName: string;
  messageStoreName: string;
}): { selectedStoreName: string; messageStoreName: string } {
  return {
    selectedStoreName: input.selectedStoreName.trim() || "매장",
    messageStoreName: input.messageStoreName.trim() || "매장",
  };
}

export function formatCatchtableStoreMismatchBody(input: {
  selectedStoreName: string;
  messageStoreName: string;
}): string {
  const names = catchtableStoreMismatchNames(input);
  return `${CATCHTABLE_STORE_MISMATCH_SELECTED_PREFIX}${names.selectedStoreName}${CATCHTABLE_STORE_MISMATCH_MESSAGE_PREFIX}${names.messageStoreName}${CATCHTABLE_STORE_MISMATCH_SUFFIX}`;
}

/** `mm/dd` from a reservation `YYYY-MM-DD` key. */
export function formatCatchtableMemoDateLabel(dateKey: string): string {
  const key = dateKey.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return "";
  }
  return `${key.slice(5, 7)}/${key.slice(8, 10)}`;
}

/** First Catchtable memo bullet: `{매장명칭} mm/dd 건`. */
export function formatCatchtableMemoStoreDateBullet(
  spaceName: string,
  dateKey: string,
): string {
  const dateLabel = formatCatchtableMemoDateLabel(dateKey);
  if (!dateLabel) {
    return "";
  }
  const store = spaceName.trim() || "매장";
  return `• ${store} ${dateLabel} 건`;
}

/** Bullet memo body for guest-memo chat after Catchtable register. */
export function formatCatchtableMemoText(
  draft: CatchtableReservationDraft,
  spaceName: string,
): string {
  const lines: string[] = ["[캐치테이블 예약 메모]"];
  const storeDateBullet = formatCatchtableMemoStoreDateBullet(
    spaceName,
    draft.dateKey,
  );
  if (storeDateBullet) {
    lines.push(storeDateBullet);
  }
  if (draft.guestNameTags) {
    lines.push(`• 고객 태그: ${draft.guestNameTags}`);
  }
  if (draft.tableType) {
    lines.push(`• 테이블: ${draft.tableType}`);
  }
  if (draft.deposit) {
    lines.push(`• 예약금: ${draft.deposit}`);
  }
  if (draft.requestNote) {
    lines.push(`• 요청사항: ${draft.requestNote}`);
  }
  if (lines.length === 1) {
    lines.push("• (부가 정보 없음)");
  }
  return lines.join("\n");
}

export const CATCHTABLE_AI_SYSTEM_PROMPT = `You extract Catchtable (캐치테이블) Kakao reservation notices into JSON.
Return ONLY a JSON object with keys:
kind: "create" | "cancel"
storeName: string (store name from the greeting before 담당자님, without 담당자님)
dateKey: "YYYY-MM-DD"
time: "HH:mm" (24-hour)
partySize: number
guestName: string (without parenthetical tags)
guestNameTags: string (text inside parentheses after the name, or "")
contactPhone: digits only
tableType: string
deposit: string
requestNote: string
If the message is not a Catchtable create/cancel notice, return {"kind":"unknown"}.`;
