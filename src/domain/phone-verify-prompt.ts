/**
 * Home prompt asking a signed-in member to verify a phone number.
 * Keep free of React/Next/DOM.
 */

export const PHONE_VERIFY_PROMPT_TITLE = "연락처를 인증해주세요";

export const PHONE_VERIFY_PROMPT_BODY = "예약 안내에 사용됩니다.";

/** Repeat visits to the home feed stay quiet for this long after a prompt. */
export const PHONE_VERIFY_PROMPT_COOLDOWN_MS = 3 * 60 * 60 * 1000;

/**
 * Show when the account has no verified phone.
 * A fresh login always shows; later home visits wait out the cooldown.
 */
export function shouldShowPhoneVerifyPrompt(input: {
  hasVerifiedPhone: boolean;
  freshLogin: boolean;
  /** Epoch ms of the last prompt, or null when never shown. */
  lastShownAtMs: number | null;
  nowMs?: number;
}): boolean {
  if (input.hasVerifiedPhone) {
    return false;
  }
  if (input.freshLogin) {
    return true;
  }
  const last = input.lastShownAtMs;
  if (last == null || !Number.isFinite(last)) {
    return true;
  }
  const nowMs = input.nowMs ?? Date.now();
  return nowMs - last >= PHONE_VERIFY_PROMPT_COOLDOWN_MS;
}
