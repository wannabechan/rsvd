/**
 * Browser adapter for the signed-in user's like count (단골 등록 매장 수).
 */

type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export async function fetchProfileLikedCount(): Promise<
  ApiResult<{ likedCount: number }>
> {
  try {
    const response = await fetch("/api/profile/liked-count", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{ likedCount: number }>;
  } catch {
    return { ok: false, error: "단골집 개수를 불러오지 못했습니다." };
  }
}
