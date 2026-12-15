/**
 * Home-header reservation-chat notice selection + copy.
 * Keep free of React/Next/DOM.
 */

import {
  RESERVATION_APPROVE_FAILURE_NOTICE_LABEL,
  reservationUnreadFloorMs,
} from "@/domain/reservation-chat";

export type HeaderChatNoticeTarget = {
  spaceId: string;
  spaceName: string;
  asOwner: boolean;
  guestEmail?: string;
  /** Display name of the counterpart who sent the unread item(s). */
  senderNickname: string;
};

export type HeaderChatNotice =
  | {
      kind: "owner_reservation_requests";
      /** Unread reservation-request count (m). */
      count: number;
      /** Store name; null when unread requests span multiple stores. */
      spaceName: string | null;
      /** Present when count === 1 (open that thread). */
      target: HeaderChatNoticeTarget | null;
    }
  | {
      kind: "messages";
      /** Unread peer-message count (n). */
      count: number;
      /** Present when count === 1. */
      senderNickname: string | null;
      target: HeaderChatNoticeTarget | null;
    }
  | {
      kind: "owner_pending_reservations";
      /** Submitted requests still awaiting approve/reject. */
      count: number;
      /** Always null — open the reservation-chat list. */
      target: null;
    }
  | {
      kind: "upcoming_favorite_reservations";
      /** Distinct spaces with an upcoming approved visit. */
      count: number;
      /** Present when count === 1 (for “{매장} 예약 완료”). */
      spaceName: string | null;
      /** Always null — open the profile calendar (reservation list). */
      target: null;
    };

export type UnreadReservationRequestItem = {
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  guestNickname: string;
  requestedAt: string;
};

export type UnreadPeerMessageItem = {
  spaceId: string;
  spaceName: string;
  asOwner: boolean;
  guestEmail: string;
  senderNickname: string;
  /** ISO timestamp of this unread message. */
  createdAt: string;
};

export function ownerReservationRequestsNoticeLabel(
  spaceName: string | null,
  count: number,
): string {
  const safeCount = Math.max(1, Math.floor(count));
  const name = spaceName?.trim();
  // Multiple stores (or unknown name): no single store to name.
  return name ? `${name} 예약 ${safeCount}개 도착` : `예약 ${safeCount}개 도착`;
}

export function peerMessagesNoticeLabel(
  count: number,
  senderNickname: string | null,
): string {
  const safeCount = Math.max(1, Math.floor(count));
  if (safeCount === 1) {
    const name = senderNickname?.trim() || "상대";
    // Approve-failure reset: short fixed label (no “메세지 도착” suffix).
    if (name === RESERVATION_APPROVE_FAILURE_NOTICE_LABEL) {
      return name;
    }
    return `${name} 메세지 도착`;
  }
  return `메세지 ${safeCount}개 도착`;
}

export function pendingOwnerReservationsNoticeLabel(count: number): string {
  const safeCount = Math.max(1, Math.floor(count));
  return `대기 예약 ${safeCount}건이 있습니다.`;
}

export function upcomingFavoriteReservationsNoticeLabel(
  count: number,
  spaceName?: string | null,
): string {
  const safeCount = Math.max(1, Math.floor(count));
  if (safeCount === 1) {
    const name = spaceName?.trim() || "매장";
    return `${name} 예약 완료`;
  }
  return `${safeCount}개 단골집 예약중`;
}

export function labelForHeaderChatNotice(notice: HeaderChatNotice): string {
  if (notice.kind === "owner_reservation_requests") {
    return ownerReservationRequestsNoticeLabel(notice.spaceName, notice.count);
  }
  if (notice.kind === "owner_pending_reservations") {
    return pendingOwnerReservationsNoticeLabel(notice.count);
  }
  if (notice.kind === "upcoming_favorite_reservations") {
    return upcomingFavoriteReservationsNoticeLabel(
      notice.count,
      notice.spaceName,
    );
  }
  return peerMessagesNoticeLabel(notice.count, notice.senderNickname);
}

/**
 * Priority: unread reservation requests → unread peer messages →
 * pending approve/reject → upcoming favorite visits.
 */
export function selectHeaderChatNotice(input: {
  unreadReservationRequests: UnreadReservationRequestItem[];
  unreadPeerMessages: UnreadPeerMessageItem[];
  pendingOwnerReservationCount?: number;
  upcomingFavoriteReservationCount?: number;
  /** Space name when upcomingFavoriteReservationCount === 1. */
  upcomingFavoriteSpaceName?: string | null;
}): HeaderChatNotice | null {
  const requests = [...input.unreadReservationRequests].sort(
    (a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt),
  );
  if (requests.length > 0) {
    const latest = requests[0]!;
    const distinctSpaceIds = new Set(requests.map((row) => row.spaceId));
    return {
      kind: "owner_reservation_requests",
      count: requests.length,
      spaceName:
        distinctSpaceIds.size === 1
          ? latest.spaceName.trim() || "매장"
          : null,
      target:
        requests.length === 1
          ? {
              spaceId: latest.spaceId,
              spaceName: latest.spaceName,
              asOwner: true,
              guestEmail: latest.guestEmail,
              senderNickname: latest.guestNickname.trim() || latest.guestEmail,
            }
          : null,
    };
  }

  const messages = [...input.unreadPeerMessages].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  if (messages.length > 0) {
    const latest = messages[0]!;
    return {
      kind: "messages",
      count: messages.length,
      senderNickname:
        messages.length === 1
          ? latest.senderNickname.trim() || latest.spaceName
          : null,
      target:
        messages.length === 1
          ? {
              spaceId: latest.spaceId,
              spaceName: latest.spaceName,
              asOwner: latest.asOwner,
              guestEmail: latest.guestEmail,
              senderNickname: latest.senderNickname.trim() || latest.spaceName,
            }
          : null,
    };
  }

  const pending = Math.max(
    0,
    Math.floor(Number(input.pendingOwnerReservationCount) || 0),
  );
  if (pending > 0) {
    return {
      kind: "owner_pending_reservations",
      count: pending,
      target: null,
    };
  }

  const upcoming = Math.max(
    0,
    Math.floor(Number(input.upcomingFavoriteReservationCount) || 0),
  );
  if (upcoming > 0) {
    return {
      kind: "upcoming_favorite_reservations",
      count: upcoming,
      spaceName:
        upcoming === 1
          ? (input.upcomingFavoriteSpaceName?.trim() || "매장")
          : null,
      target: null,
    };
  }

  return null;
}

/** Count peer-role messages after a last-read watermark. */
export function listUnreadPeerMessagesFromThread(input: {
  messages: Array<{ role: string; createdAt: string; text?: string }>;
  peerRole: "guest" | "restaurant";
  lastReadAt: string | null;
  spaceId: string;
  spaceName: string;
  asOwner: boolean;
  guestEmail: string;
  senderNickname: string;
}): UnreadPeerMessageItem[] {
  const floor = reservationUnreadFloorMs(input.lastReadAt, input.messages);
  const items: UnreadPeerMessageItem[] = [];
  for (const message of input.messages) {
    if (message.role !== input.peerRole) {
      continue;
    }
    const createdMs = Date.parse(message.createdAt);
    if (!Number.isFinite(createdMs) || createdMs <= floor) {
      continue;
    }
    // Ignore empty structural system-adjacent bubbles mistaken as peer text.
    if (typeof message.text === "string" && !message.text.trim()) {
      continue;
    }
    items.push({
      spaceId: input.spaceId,
      spaceName: input.spaceName,
      asOwner: input.asOwner,
      guestEmail: input.guestEmail,
      senderNickname: input.senderNickname,
      createdAt: message.createdAt,
    });
  }
  return items;
}
