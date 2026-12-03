/**
 * Browser adapter for the 단골집 등록 요청 QR token API.
 */

type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export async function fetchCandidateInviteQr(): Promise<
  ApiResult<{ url: string; ttlSeconds: number }>
> {
  try {
    const response = await fetch("/api/space-candidates/invite-token", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      url: string;
      ttlSeconds: number;
    }>;
  } catch {
    return { ok: false, error: "QR 코드를 만들지 못했습니다." };
  }
}
