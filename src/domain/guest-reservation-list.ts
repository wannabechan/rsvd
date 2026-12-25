/**
 * Guest reservation list views: chat dashboard cap vs full-history snapshots.
 * Keep free of React/Next/DOM.
 */

import {
  GUEST_RESERVATION_CHAT_LIST_LIMIT,
  guestInboxIdsFromLiveRecords,
  guestThreadActivityScore,
  takeGuestReservationChatListRecords,
} from "@/domain/guest-reservation-chat-list";
import {
  formatLoyaltyIndexDisplay,
  loyaltyIndexRawForRecord,
  LOYALTY_INDEX_BASE,
} from "@/domain/loyalty-index";
import {
  listUpcomingApprovedGuestReservations,
  type UpcomingGuestReservation,
} from "@/domain/profile-calendar";
import {
  hasInProgressReservation,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";

export {
  GUEST_RESERVATION_CHAT_LIST_LIMIT,
  guestInboxIdsFromLiveRecords,
  guestThreadActivityScore,
  takeGuestReservationChatListRecords,
};

export type GuestBookmarkReservationSnapshot = {
  spaceId: string;
  loyaltyRaw: number;
  loyaltyDisplay: string;
  upcoming: UpcomingGuestReservation | null;
  inProgress: boolean;
};

export function guestBookmarkReservationSnapshots(
  records: readonly ReservationRequestRecord[],
  now: Date = new Date(),
): GuestBookmarkReservationSnapshot[] {
  const upcomingBySpaceId = new Map(
    listUpcomingApprovedGuestReservations(records, now).map(
      (row) => [row.spaceId, row] as const,
    ),
  );
  return records.map((record) => {
    const loyaltyRaw = loyaltyIndexRawForRecord(record, now);
    return {
      spaceId: record.spaceId,
      loyaltyRaw,
      loyaltyDisplay: formatLoyaltyIndexDisplay(loyaltyRaw),
      upcoming: upcomingBySpaceId.get(record.spaceId) ?? null,
      inProgress: hasInProgressReservation(record, now),
    };
  });
}

export function guestBookmarkSnapshotBySpaceId(
  snapshots: readonly GuestBookmarkReservationSnapshot[],
): Map<string, GuestBookmarkReservationSnapshot> {
  return new Map(snapshots.map((row) => [row.spaceId, row]));
}

export function guestBookmarkLoyaltyRaw(
  snapshot: GuestBookmarkReservationSnapshot | undefined,
): number {
  return snapshot?.loyaltyRaw ?? LOYALTY_INDEX_BASE;
}

export function guestBookmarkLoyaltyDisplay(
  snapshot: GuestBookmarkReservationSnapshot | undefined,
): string {
  return snapshot?.loyaltyDisplay ?? formatLoyaltyIndexDisplay(LOYALTY_INDEX_BASE);
}
