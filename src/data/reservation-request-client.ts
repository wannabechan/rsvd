/**
 * Browser adapter for reservation-request APIs.
 */

import type { GuestBookmarkReservationSnapshot } from "@/domain/guest-reservation-list";
import type { HeaderChatNotice } from "@/domain/header-chat-notices";
import type { UpcomingGuestReservation } from "@/domain/profile-calendar";
import type {
  ReservationOccupancyMap,
  ReservationSlotClosureMap,
} from "@/domain/reservation-availability";
import type { PersistedReservationChatThread } from "@/domain/reservation-chat-persistence";
import type {
  ReservationOwnerDecision,
  ReservationRequestRecord,
} from "@/domain/reservation-request";
import type { RsvClubNativeHold } from "@/domain/rsvclub-holds";

type ApiResult<T> =
  | ({ ok: true } & T)
  | ({ ok: false; error: string } & Partial<T> & {
      approveFailedReset?: boolean;
      cancelSyncFailed?: boolean;
      /** Approve failure reason for client mapping (sold out vs Club sync). */
      code?: "slot_sold_out" | "club_sync";
    });

/** Club-native holds for owner/staff calendar merge. */
export async function fetchOwnerRsvClubHolds(input: {
  fromDateKey: string;
  toDateKey: string;
  signal?: AbortSignal;
}): Promise<ApiResult<{ holds: RsvClubNativeHold[] }>> {
  try {
    const params = new URLSearchParams({
      from: input.fromDateKey,
      to: input.toDateKey,
    });
    const response = await fetch(`/api/owner/rsvclub-holds?${params}`, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: input.signal,
    });
    return (await response.json()) as ApiResult<{ holds: RsvClubNativeHold[] }>;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { ok: false, error: "aborted" };
    }
    return { ok: false, error: "Club 예약을 불러오지 못했습니다." };
  }
}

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

/** Sync unsubmitted guest chat history (system start/stop) for the guest list. */
export async function saveGuestReservationChatDraft(input: {
  spaceId: string;
  guestNickname: string;
  thread: PersistedReservationChatThread;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/draft", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약챗 임시 저장에 실패했습니다." };
  }
}

export async function fetchReservationChatHeaderNotice(): Promise<
  ApiResult<{ notice: HeaderChatNotice | null; unreadChatCount?: number }>
> {
  try {
    const response = await fetch("/api/reservation-chat/notices", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      notice: HeaderChatNotice | null;
      unreadChatCount?: number;
    }>;
  } catch {
    return { ok: false, error: "알림을 불러오지 못했습니다." };
  }
}

export async function fetchOwnerReservationRequestThreads(options?: {
  view?: "summary";
}): Promise<ApiResult<{ requests: ReservationRequestRecord[]; rev?: string }>> {
  try {
    const params = new URLSearchParams({ scope: "all" });
    if (options?.view) {
      params.set("view", options.view);
    }
    const response = await fetch(
      `/api/owner/reservation-requests?${params.toString()}`,
      {
        credentials: "same-origin",
        cache: "no-store",
      },
    );
    return (await response.json()) as ApiResult<{
      requests: ReservationRequestRecord[];
      rev?: string;
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchOwnerReservationListRevision(): Promise<
  ApiResult<{ rev: string }>
> {
  try {
    const response = await fetch("/api/owner/reservation-requests?view=rev", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{ rev: string }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

/** Active staff: store-side threads for accepted comanager spaces. */
export async function fetchStaffReservationRequestThreads(options?: {
  view?: "summary";
}): Promise<ApiResult<{ requests: ReservationRequestRecord[] }>> {
  try {
    const query = options?.view
      ? `?view=${encodeURIComponent(options.view)}`
      : "";
    const response = await fetch(`/api/staff/reservation-requests${query}`, {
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

export async function fetchSpaceReservationOccupancy(
  spaceId: string,
): Promise<
  ApiResult<{
    occupancy: ReservationOccupancyMap;
    closures: ReservationSlotClosureMap;
  }>
> {
  try {
    const response = await fetch(
      `/api/reservation-requests/occupancy?spaceId=${encodeURIComponent(spaceId)}`,
      {
        credentials: "same-origin",
        cache: "no-store",
      },
    );
    const data = (await response.json()) as ApiResult<{
      occupancy: ReservationOccupancyMap;
      closures?: ReservationSlotClosureMap;
    }>;
    if (!data.ok) {
      return data;
    }
    return {
      ok: true,
      occupancy: data.occupancy,
      closures: data.closures ?? {},
    };
  } catch {
    return { ok: false, error: "예약 가능 여부를 불러오지 못했습니다." };
  }
}

export async function fetchGuestReservationRequestThreads(options?: {
  view?: "summary" | "chat";
  spaceId?: string;
}): Promise<ApiResult<{ requests: ReservationRequestRecord[]; rev?: string }>> {
  try {
    const params = new URLSearchParams();
    if (options?.view) {
      params.set("view", options.view);
    }
    if (options?.spaceId) {
      params.set("spaceId", options.spaceId);
    }
    const query = params.toString();
    const response = await fetch(
      query ? `/api/reservation-requests?${query}` : "/api/reservation-requests",
      {
        credentials: "same-origin",
        cache: "no-store",
      },
    );
    return (await response.json()) as ApiResult<{
      requests: ReservationRequestRecord[];
      rev?: string;
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchGuestUpcomingReservations(): Promise<
  ApiResult<{ upcoming: UpcomingGuestReservation[] }>
> {
  try {
    const response = await fetch("/api/reservation-requests?view=upcoming", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      upcoming: UpcomingGuestReservation[];
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchGuestBookmarkReservations(): Promise<
  ApiResult<{ snapshots: GuestBookmarkReservationSnapshot[] }>
> {
  try {
    const response = await fetch("/api/reservation-requests?view=bookmark", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      snapshots: GuestBookmarkReservationSnapshot[];
    }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

export async function fetchGuestReservationListRevision(): Promise<
  ApiResult<{ rev: string }>
> {
  try {
    const response = await fetch("/api/reservation-requests?view=rev", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{ rev: string }>;
  } catch {
    return { ok: false, error: "예약 요청을 불러오지 못했습니다." };
  }
}

/** Viewer 단골지수 ranks by spaceId on the 단골집 관리 page. */
export type BookmarkLoyaltyRanks = Record<string, number>;

export async function fetchBookmarkLoyaltyRanks(): Promise<
  ApiResult<{ ranks: BookmarkLoyaltyRanks }>
> {
  try {
    const response = await fetch("/api/profile/bookmark-ranks", {
      credentials: "same-origin",
      cache: "no-store",
    });
    return (await response.json()) as ApiResult<{
      ranks: BookmarkLoyaltyRanks;
    }>;
  } catch {
    return { ok: false, error: "단골지수 순위를 불러오지 못했습니다." };
  }
}

export async function fetchReservationRequestThread(input: {
  spaceId: string;
  guestEmail: string;
  asOwner?: boolean;
  /** Default true. Pass false for list/preview so unread watermarks stay. */
  markRead?: boolean;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const params = new URLSearchParams({
      spaceId: input.spaceId,
      guestEmail: input.guestEmail,
    });
    if (input.asOwner) {
      params.set("asOwner", "1");
    }
    if (input.markRead === false) {
      params.set("markRead", "0");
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

export async function submitReservationOwnerDecision(input: {
  spaceId: string;
  guestEmail: string;
  decision: ReservationOwnerDecision;
  thread: PersistedReservationChatThread;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/decision", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 결정 저장에 실패했습니다." };
  }
}

export async function syncApprovedReservationMessages(input: {
  spaceId: string;
  guestEmail: string;
  asOwner: boolean;
  thread: PersistedReservationChatThread;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 메시지 저장에 실패했습니다." };
  }
}

export async function appendApprovedReservationMessage(input: {
  spaceId: string;
  guestEmail: string;
  asOwner: boolean;
  message: {
    id: string;
    role: "guest" | "restaurant" | "system";
    text: string;
    createdAt: string;
  };
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spaceId: input.spaceId,
        guestEmail: input.guestEmail,
        asOwner: input.asOwner,
        appendMessage: input.message,
      }),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 메시지 저장에 실패했습니다." };
  }
}

export async function submitGuestReservationCancelFlowStep(input: {
  spaceId: string;
  guestEmail: string;
  kind:
    | "ask"
    | "continue"
    | "final_ask"
    | "done"
    | "day_blocked"
    | "request_cancel";
  /** Store operator canceling an admin-registered booking. */
  asOwner?: boolean;
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spaceId: input.spaceId,
        guestEmail: input.guestEmail,
        asOwner: Boolean(input.asOwner),
        guestCancelFlowKind: input.kind,
      }),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 취소를 처리할 수 없습니다." };
  }
}

export async function submitOwnerReservationRejectFlowStep(input: {
  spaceId: string;
  guestEmail: string;
  kind: "ask" | "continue" | "reason_ask" | "final_ask" | "done";
  reason?: "no_seat" | "closed" | "sold_out" | "other";
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spaceId: input.spaceId,
        guestEmail: input.guestEmail,
        asOwner: true,
        ownerRejectFlowKind: input.kind,
        ...(input.reason ? { ownerRejectReason: input.reason } : {}),
      }),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "예약 거절을 처리할 수 없습니다." };
  }
}

export async function submitOwnerVisitReviewChoice(input: {
  spaceId: string;
  guestEmail: string;
  choice: "best" | "so_so" | "no_show";
}): Promise<ApiResult<{ request: ReservationRequestRecord }>> {
  try {
    const response = await fetch("/api/reservation-requests/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spaceId: input.spaceId,
        guestEmail: input.guestEmail,
        asOwner: true,
        visitReviewChoice: input.choice,
      }),
    });
    return (await response.json()) as ApiResult<{
      request: ReservationRequestRecord;
    }>;
  } catch {
    return { ok: false, error: "방문 평가를 저장할 수 없습니다." };
  }
}
