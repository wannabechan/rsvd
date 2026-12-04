/**
 * Browser adapter for the 단골집 등록 요청 QR APIs.
 */

import type { CandidateInviteClaimOutcome } from "@/domain/candidate-invite-landing";

type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string };

async function postJson<T>(
  url: string,
  body: unknown,
  failure: string,
  /** Fail fast: the QR flow must settle within seconds, not hang. */
  timeoutMs = 10_000,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      // Bound the request so a stalled network never leaves the caller
      // hanging on a loading screen with no way out.
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(body ?? {}),
    });
    return (await response.json()) as ApiResult<T>;
  } catch {
    return { ok: false, error: failure };
  }
}

/** Requester side: issue a fresh QR token + the URL to encode. */
export function fetchCandidateInviteQr(): Promise<
  ApiResult<{ url: string; ttlSeconds: number }>
> {
  return postJson(
    "/api/space-candidates/invite-token",
    {},
    "QR 코드를 만들지 못했습니다.",
  );
}

/** Owner side: scanned token accepted and pinned (works logged out). */
export function scanCandidateInvite(
  token: string,
): Promise<ApiResult<Record<never, never>>> {
  return postJson(
    "/api/space-candidates/invite-scan",
    { token },
    "QR 코드를 확인하지 못했습니다.",
    3_000,
  );
}

/** Owner side (logged in): resolve the scanned QR. */
export function claimCandidateInviteRequest(
  token: string,
): Promise<ApiResult<{ outcome: CandidateInviteClaimOutcome }>> {
  return postJson(
    "/api/space-candidates/invite-claim",
    { token },
    "초대를 처리하지 못했습니다.",
    4_000,
  );
}
