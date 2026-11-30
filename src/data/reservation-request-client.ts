/**
 * Browser adapter for reservation-request APIs.
 */

import type { HeaderChatNotice } from "@/domain/header-chat-notices";
import type { PersistedReservationChatThread } from "@/domain/reservation-chat-persistence";
import type { OwnerReservationRequestNotice } from "@/domain/reservation-request";
import type { ReservationRequestRecord } from "@/domain/reservation-request";

type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

export async function submitReservationRequest(input: {
  spaceId: string;
  guestNickname: string;
  thread: PersistedReservationChatThread;
  /** Default true. Pass false when re-syncing an already-submitted local thread. */
  markOwnerUnread?: boolean;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 요청 저장에 실패했습니다." };
  }
}

export async function fetchOwnerUnreadReservationRequests(): Promise<
  ApiResult<{ requests: OwnerReservationRequestNotice[] }>
> {
  try {
    const response = await fetch("/api/owner/reservation-requests", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      requests: OwnerReservationRequestNotice[];
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchReservationChatHeaderNotice(): Promise<
  ApiResult<{ notice: HeaderChatNotice | null }>
> {
  try {
    const response = await fetch("/api/reservation-chat/notices", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      notice: HeaderChatNotice | null;
    }>;
  } catch {
    return { ok: false, error: "알림을 불러오지 못했습니다." };
  }
}

export async function fetchOwnerReservationRequestThreads(): Promise<
  ApiResult<{ requests: ReservationRequestRecord[] }>
> {
  try {
    const response = await fetch("/api/owner/reservation-requests?scope=all", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      requests: ReservationRequestRecord[];
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchReservationRequestThread(input: {
  spaceId: string;
  guestEmail: string;
  asOwner?: boolean;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const params = new URLSearchParams({
      spaceId: input.spaceId,
      guestEmail: input.guestEmail,
    });
    if (input.asOwner) {
      params.set("asOwner", "1");
    }
    const response = await fetch(
      `/api/reservation-requests/thread?${params.toString()}`,
      {
        credentials: "same-origin",
        cache: "no-store",
      },
    );
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}
