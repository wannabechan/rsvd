/**
 * Pure domain types, copy, and validation for per-space guest memos.
 * Keep free of React/Next/DOM.
 */

import { normalizeEmail } from "./auth.ts";
import { toSeoulDateKey } from "./reservation-availability.ts";
import {
  CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT_LEGACY,
  formatCatchtableMemoStoreDateBullet,
  isCatchtableAdminNickname,
} from "./catchtable-message.ts";

export type GuestMemoEntry = {
  id: string;
  spaceId: string;
  /** Resolved store name attached on read for cross-store memo feeds. */
  spaceName?: string;
  guestEmail: string;
  authorEmail: string;
  authorNickname: string;
  text: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  /** Catchtable register slot date (`YYYY-MM-DD`) for cancel-memo matching. */
  catchtableDateKey?: string;
  /** Catchtable register slot time (`HH:mm`) for cancel-memo matching. */
  catchtableTime?: string;
  /** Asia/Seoul date (`YYYY-MM-DD`) when this Catchtable booking was cancelled. */
  catchtableCancelledOn?: string;
};

export const GUEST_MEMO_DELETED_TEXT = "삭제되었습니다.";
export const GUEST_MEMO_EDITED_TAG = "(수정됨)";
export const GUEST_MEMO_EMPTY_TEXT = "등록된 메모가 없습니다.";
export const GUEST_MEMO_INPUT_PLACEHOLDER = "손님 메모를 입력하세요.";
export const GUEST_MEMO_MAX_LENGTH = 1000;
/** Auto Catchtable register memo speaker. */
export const GUEST_MEMO_SYSTEM_AUTHOR_NICKNAME = "rsvd.";
/** Legacy Catchtable auto-memo speaker stored before the rsvd. label. */
export const GUEST_MEMO_LEGACY_SYSTEM_AUTHOR_NICKNAME = "시스템";
export const GUEST_MEMO_CATCHTABLE_HEADER = "[캐치테이블 예약 메모]";

export function guestMemoModalTitle(guestNickname: string): string {
  const name = guestNickname.trim() || "회원";
  return `${name} 님 메모`;
}

/**
 * Title-right loyalty suffix for the guest memo chat header.
 * `indexDisplay` is the one-decimal guest↔space 단골지수 string.
 */
export function guestMemoLoyaltyTitleSuffix(indexDisplay: string): string {
  const display = indexDisplay.trim() || "10.0";
  return `(단골지수 ${display})`;
}

/** True when the viewer is opening a memo about themselves — entry must be blocked. */
export function isGuestMemoSelfTarget(
  viewerEmail: string | null | undefined,
  guestEmail: string | null | undefined,
): boolean {
  const viewer = normalizeEmail(viewerEmail);
  const guest = normalizeEmail(guestEmail);
  return Boolean(viewer && guest && viewer === guest);
}

export function normalizeGuestMemoText(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > GUEST_MEMO_MAX_LENGTH) {
    return null;
  }
  return trimmed;
}

export function createGuestMemoId(): string {
  return `gm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** True for Catchtable auto memos, including legacy "시스템" speaker rows. */
export function isGuestMemoSystemAuthor(
  memo: Pick<GuestMemoEntry, "authorNickname" | "text">,
): boolean {
  const nickname =
    typeof memo.authorNickname === "string" ? memo.authorNickname.trim() : "";
  if (
    nickname === GUEST_MEMO_SYSTEM_AUTHOR_NICKNAME ||
    nickname === GUEST_MEMO_LEGACY_SYSTEM_AUTHOR_NICKNAME
  ) {
    return true;
  }
  const text = typeof memo.text === "string" ? memo.text.trim() : "";
  return text.startsWith(GUEST_MEMO_CATCHTABLE_HEADER);
}

/** Speaker label shown in memo chat. */
export function guestMemoAuthorDisplayName(
  memo: Pick<GuestMemoEntry, "authorNickname" | "text">,
): string {
  if (isGuestMemoSystemAuthor(memo)) {
    return GUEST_MEMO_SYSTEM_AUTHOR_NICKNAME;
  }
  const nickname =
    typeof memo.authorNickname === "string" ? memo.authorNickname.trim() : "";
  return nickname || "운영자";
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export function normalizeGuestMemoCatchtableDateKey(
  raw: unknown,
): string | null {
  const value = typeof raw === "string" ? raw.trim() : "";
  return DATE_KEY_RE.test(value) ? value : null;
}

export function normalizeGuestMemoCatchtableTime(raw: unknown): string | null {
  const value = typeof raw === "string" ? raw.trim() : "";
  return TIME_RE.test(value) ? value : null;
}

/** `mm월 dd일 취소 처리됨` from an Asia/Seoul `YYYY-MM-DD` cancel date. */
export function formatGuestMemoCatchtableCancelledText(
  dateKey: string,
): string {
  const key = normalizeGuestMemoCatchtableDateKey(dateKey);
  if (!key) {
    return "";
  }
  return `${key.slice(5, 7)}월 ${key.slice(8, 10)}일 취소 처리됨`;
}

function isOpenCatchtableRegisterMemo(
  memo: GuestMemoEntry,
  spaceId: string,
): boolean {
  if (memo.deletedAt) {
    return false;
  }
  if ((memo.spaceId || "").trim() !== spaceId) {
    return false;
  }
  if (!isGuestMemoSystemAuthor(memo)) {
    return false;
  }
  return !normalizeGuestMemoCatchtableDateKey(memo.catchtableCancelledOn);
}

/**
 * Catchtable auto-memo for the cancelled booking.
 * Prefer slot date+time stamped at register; legacy rows without a slot
 * fall back to the latest unmarked Catchtable memo for that guest.
 */
export function findCatchtableRegisterMemoForCancel(
  memos: readonly GuestMemoEntry[],
  input: { spaceId: string; dateKey: string; time: string },
): GuestMemoEntry | null {
  const spaceId = input.spaceId.trim();
  const dateKey = normalizeGuestMemoCatchtableDateKey(input.dateKey);
  const time = normalizeGuestMemoCatchtableTime(input.time);
  if (!spaceId || !dateKey || !time) {
    return null;
  }

  const open = memos.filter((memo) => isOpenCatchtableRegisterMemo(memo, spaceId));
  const slotMatches = open.filter((memo) => {
    const memoDate = normalizeGuestMemoCatchtableDateKey(memo.catchtableDateKey);
    const memoTime = normalizeGuestMemoCatchtableTime(memo.catchtableTime);
    return memoDate === dateKey && memoTime === time;
  });
  if (slotMatches.length > 0) {
    return slotMatches[slotMatches.length - 1] ?? null;
  }

  const legacy = open.filter(
    (memo) =>
      !normalizeGuestMemoCatchtableDateKey(memo.catchtableDateKey) &&
      !normalizeGuestMemoCatchtableTime(memo.catchtableTime),
  );
  return legacy[legacy.length - 1] ?? null;
}

export type CatchtableMemoBackfillMessage = {
  id?: string;
  text?: string;
  createdAt?: string;
  showReservationConfirmedSummary?: boolean;
  reservationSummary?: {
    dateKey?: string;
    time?: string;
    nickname?: string;
  } | null;
};

export type CatchtableMemoCycle = {
  registeredAt: string;
  dateKey: string;
  time: string;
  cancelledAt: string | null;
};

export type CatchtableMemoBackfillPatch = {
  memoId: string;
  catchtableDateKey?: string;
  catchtableTime?: string;
  catchtableCancelledOn?: string;
};

const REGISTER_DISCLAIMER_PREFIX = "catchtable-register-disclaimer-";
const CANCEL_DISCLAIMER_PREFIX = "catchtable-cancel-disclaimer-";
const CONFIRMED_CARD_ID_PREFIX = "reservation-confirmed-";
const MEMO_REGISTER_SKEW_MS = 2 * 60 * 1000;

function messageCreatedAt(message: CatchtableMemoBackfillMessage): string {
  return typeof message.createdAt === "string" ? message.createdAt.trim() : "";
}

function isCatchtableRegisterDisclaimer(
  message: CatchtableMemoBackfillMessage,
): boolean {
  const id = typeof message.id === "string" ? message.id : "";
  const text = typeof message.text === "string" ? message.text.trim() : "";
  return (
    id.startsWith(REGISTER_DISCLAIMER_PREFIX) ||
    text === CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT ||
    text === CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT_LEGACY
  );
}

function isCatchtableCancelDisclaimer(
  message: CatchtableMemoBackfillMessage,
): boolean {
  const id = typeof message.id === "string" ? message.id : "";
  const text = typeof message.text === "string" ? message.text.trim() : "";
  return (
    id.startsWith(CANCEL_DISCLAIMER_PREFIX) ||
    text === CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT
  );
}

/** Asia/Seoul `YYYY-MM-DD` for an ISO timestamp. */
export function guestMemoSeoulDateKeyFromIso(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return null;
  }
  return toSeoulDateKey(new Date(ms));
}

/**
 * Reconstruct Catchtable register/cancel cycles from reservation-chat rows.
 * Completed visits stay uncancelled; only a Catchtable cancel disclaimer closes
 * a cycle as cancelled.
 */
export function listCatchtableMemoCycles(
  messages: readonly CatchtableMemoBackfillMessage[],
): CatchtableMemoCycle[] {
  const cycles: CatchtableMemoCycle[] = [];
  let pendingConfirm: {
    registeredAt: string;
    dateKey: string;
    time: string;
  } | null = null;
  let open: CatchtableMemoCycle | null = null;

  const flushPendingConfirm = () => {
    if (!pendingConfirm) {
      return;
    }
    open = {
      registeredAt: pendingConfirm.registeredAt,
      dateKey: pendingConfirm.dateKey,
      time: pendingConfirm.time,
      cancelledAt: null,
    };
    cycles.push(open);
    pendingConfirm = null;
  };

  for (const message of messages) {
    const createdAt = messageCreatedAt(message);
    const summary = message.reservationSummary;
    const dateKey = normalizeGuestMemoCatchtableDateKey(summary?.dateKey);
    const time = normalizeGuestMemoCatchtableTime(summary?.time);
    const confirmedCard =
      Boolean(message.showReservationConfirmedSummary) ||
      (typeof message.id === "string" &&
        message.id.startsWith(CONFIRMED_CARD_ID_PREFIX));
    if (
      confirmedCard &&
      dateKey &&
      time &&
      isCatchtableAdminNickname(summary?.nickname)
    ) {
      flushPendingConfirm();
      pendingConfirm = {
        registeredAt: createdAt,
        dateKey,
        time,
      };
    }

    if (isCatchtableRegisterDisclaimer(message)) {
      if (pendingConfirm) {
        flushPendingConfirm();
      } else if (!open) {
        open = {
          registeredAt: createdAt,
          dateKey: dateKey ?? "",
          time: time ?? "",
          cancelledAt: null,
        };
        cycles.push(open);
      }
      continue;
    }

    if (isCatchtableCancelDisclaimer(message)) {
      flushPendingConfirm();
      if (open && !open.cancelledAt) {
        open.cancelledAt = createdAt || open.registeredAt;
        if (!open.dateKey && dateKey) {
          open.dateKey = dateKey;
        }
        if (!open.time && time) {
          open.time = time;
        }
        open = null;
      }
    }
  }

  flushPendingConfirm();
  return cycles;
}

function catchtableAutoMemosChronological(
  memos: readonly GuestMemoEntry[],
): GuestMemoEntry[] {
  return memos
    .filter((memo) => !memo.deletedAt && isGuestMemoSystemAuthor(memo))
    .slice()
    .sort((left, right) => {
      const diff =
        (Date.parse(left.createdAt) || 0) - (Date.parse(right.createdAt) || 0);
      return diff !== 0 ? diff : left.id.localeCompare(right.id);
    });
}

/**
 * Pair Catchtable auto-memos to chat cycles and propose slot/cancel stamps.
 * Unmatched memos are left unchanged.
 */
export function planCatchtableMemoBackfill(
  memos: readonly GuestMemoEntry[],
  cycles: readonly CatchtableMemoCycle[],
): CatchtableMemoBackfillPatch[] {
  const autoMemos = catchtableAutoMemosChronological(memos);
  const used = new Set<string>();
  const patches: CatchtableMemoBackfillPatch[] = [];

  for (let index = 0; index < cycles.length; index += 1) {
    const cycle = cycles[index]!;
    const nextRegisteredAt = cycles[index + 1]?.registeredAt ?? "";
    const cycleStartMs = Date.parse(cycle.registeredAt) || 0;
    const nextStartMs = nextRegisteredAt ? Date.parse(nextRegisteredAt) || 0 : 0;
    const slotDate = normalizeGuestMemoCatchtableDateKey(cycle.dateKey);
    const slotTime = normalizeGuestMemoCatchtableTime(cycle.time);

    const unused = autoMemos.filter((memo) => !used.has(memo.id));
    const slotMatch = unused.find((memo) => {
      const memoDate = normalizeGuestMemoCatchtableDateKey(memo.catchtableDateKey);
      const memoTime = normalizeGuestMemoCatchtableTime(memo.catchtableTime);
      return Boolean(slotDate && slotTime && memoDate === slotDate && memoTime === slotTime);
    });
    const timedMatch = unused.find((memo) => {
      const createdMs = Date.parse(memo.createdAt) || 0;
      if (cycleStartMs && createdMs + MEMO_REGISTER_SKEW_MS < cycleStartMs) {
        return false;
      }
      if (nextStartMs && createdMs >= nextStartMs) {
        return false;
      }
      return true;
    });
    const match = slotMatch ?? timedMatch;
    if (!match) {
      continue;
    }
    used.add(match.id);

    const patch: CatchtableMemoBackfillPatch = { memoId: match.id };
    if (slotDate && !normalizeGuestMemoCatchtableDateKey(match.catchtableDateKey)) {
      patch.catchtableDateKey = slotDate;
    }
    if (slotTime && !normalizeGuestMemoCatchtableTime(match.catchtableTime)) {
      patch.catchtableTime = slotTime;
    }
    if (cycle.cancelledAt && !normalizeGuestMemoCatchtableDateKey(match.catchtableCancelledOn)) {
      const cancelledOn = guestMemoSeoulDateKeyFromIso(cycle.cancelledAt);
      if (cancelledOn) {
        patch.catchtableCancelledOn = cancelledOn;
      }
    }
    if (
      patch.catchtableDateKey ||
      patch.catchtableTime ||
      patch.catchtableCancelledOn
    ) {
      patches.push(patch);
    }
  }

  return patches;
}

const CATCHTABLE_MEMO_STORE_DATE_BULLET_RE = /^• .+ \d{2}\/\d{2} 건$/;
const CATCHTABLE_MEMO_STORE_DATE_LEGACY_BULLET_RE =
  /^• (.+) (\d{2})월 (\d{2})일 건$/;
const CATCHTABLE_MEMO_EMPTY_EXTRA_LINE = "• (부가 정보 없음)";

/**
 * Insert or rewrite the first Catchtable memo bullet as `{매장} mm/dd 건`.
 * Returns null when the memo is not a Catchtable auto memo or already current.
 */
export function insertCatchtableMemoStoreDateLine(
  text: string,
  spaceName: string,
  dateKey: string,
): string | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if ((lines[0] ?? "").trim() !== GUEST_MEMO_CATCHTABLE_HEADER) {
    return null;
  }
  const firstBullet = (lines[1] ?? "").trim();
  if (CATCHTABLE_MEMO_STORE_DATE_BULLET_RE.test(firstBullet)) {
    return null;
  }
  const legacy = CATCHTABLE_MEMO_STORE_DATE_LEGACY_BULLET_RE.exec(firstBullet);
  if (legacy) {
    const rewritten = `• ${legacy[1]} ${legacy[2]}/${legacy[3]} 건`;
    return [lines[0] ?? GUEST_MEMO_CATCHTABLE_HEADER, rewritten, ...lines.slice(2)].join(
      "\n",
    );
  }
  const bullet = formatCatchtableMemoStoreDateBullet(spaceName, dateKey);
  if (!bullet) {
    return null;
  }
  const next = [lines[0] ?? GUEST_MEMO_CATCHTABLE_HEADER, bullet, ...lines.slice(1)];
  const extras = next
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean);
  if (
    extras.length === 2 &&
    extras[0] === bullet &&
    extras[1] === CATCHTABLE_MEMO_EMPTY_EXTRA_LINE
  ) {
    return [next[0], bullet].join("\n");
  }
  return next.join("\n");
}

/**
 * Resolve each Catchtable auto-memo's reservation date from stamped slots
 * or remaining chat cycles. Unmatched memos are omitted.
 */
export function resolveCatchtableMemoDateKeys(
  memos: readonly GuestMemoEntry[],
  cycles: readonly CatchtableMemoCycle[],
): Map<string, string> {
  const dates = new Map<string, string>();
  const autoMemos = catchtableAutoMemosChronological(memos);
  const used = new Set<string>();
  for (const memo of autoMemos) {
    const stamped = normalizeGuestMemoCatchtableDateKey(memo.catchtableDateKey);
    if (stamped) {
      dates.set(memo.id, stamped);
      used.add(memo.id);
    }
  }
  for (let index = 0; index < cycles.length; index += 1) {
    const cycle = cycles[index]!;
    const nextRegisteredAt = cycles[index + 1]?.registeredAt ?? "";
    const cycleStartMs = Date.parse(cycle.registeredAt) || 0;
    const nextStartMs = nextRegisteredAt ? Date.parse(nextRegisteredAt) || 0 : 0;
    const slotDate = normalizeGuestMemoCatchtableDateKey(cycle.dateKey);
    const slotTime = normalizeGuestMemoCatchtableTime(cycle.time);
    if (!slotDate) {
      continue;
    }
    const unused = autoMemos.filter((memo) => !used.has(memo.id));
    const slotMatch = unused.find((memo) => {
      const memoDate = normalizeGuestMemoCatchtableDateKey(memo.catchtableDateKey);
      const memoTime = normalizeGuestMemoCatchtableTime(memo.catchtableTime);
      return Boolean(slotTime && memoDate === slotDate && memoTime === slotTime);
    });
    const timedMatch = unused.find((memo) => {
      const createdMs = Date.parse(memo.createdAt) || 0;
      if (cycleStartMs && createdMs + MEMO_REGISTER_SKEW_MS < cycleStartMs) {
        return false;
      }
      if (nextStartMs && createdMs >= nextStartMs) {
        return false;
      }
      return true;
    });
    const match = slotMatch ?? timedMatch;
    if (!match) {
      continue;
    }
    used.add(match.id);
    if (!dates.has(match.id)) {
      dates.set(match.id, slotDate);
    }
  }
  return dates;
}
