/**
 * Pure domain types, copy, and validation for per-space guest memos.
 * Keep free of React/Next/DOM.
 */

import { normalizeEmail } from "@/domain/auth";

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
};

export const GUEST_MEMO_DELETED_TEXT = "삭제되었습니다.";
export const GUEST_MEMO_EDITED_TAG = "(수정됨)";
export const GUEST_MEMO_EMPTY_TEXT = "등록된 메모가 없습니다.";
export const GUEST_MEMO_INPUT_PLACEHOLDER = "손님 메모를 입력하세요.";
export const GUEST_MEMO_MAX_LENGTH = 1000;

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
