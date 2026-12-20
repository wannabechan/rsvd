/**
 * RSVD ↔ RSV Club reservation create/cancel sync (blocking, fail-closed).
 */

import {
  formatRsvClubReservationSyncError,
  formatRsvClubSyncedGuestName,
  isRsvClubLinkedSpace,
  RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
  RSV_CLUB_SYNC_CAUSE_API_UNCONFIGURED,
  RSV_CLUB_SYNC_CAUSE_PLATFORM_OFF,
  RSV_CLUB_SYNC_CAUSE_SETTINGS_UNAVAILABLE,
  summarizeRsvClubReservationSyncCause,
} from "@/domain/rsvclub-integration";
import {
  cancelRsvClubPartnerReservation,
  createRsvClubPartnerReservation,
  isRsvClubApiConfigured,
} from "@/lib/rsvclub-client";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";
import { isRedisConfigured } from "@/lib/redis";

export class RsvClubSyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RsvClubSyncError";
  }
}

export { isRsvClubLinkedSpace };

export async function shouldSyncRsvClubReservation(space: {
  rsvClubIntegrationEnabled?: boolean;
  rsvClubSpaceId?: string;
}): Promise<boolean> {
  if (!isRsvClubLinkedSpace(space)) {
    return false;
  }
  // Linked + platform on → sync is required (fail closed if API misconfigured).
  return isRsvClubIntegrationEnabled();
}

/**
 * Linked store must sync. Platform OFF is an error (not a silent RSVD-only approve).
 * @returns true when Club create/cancel sync must run.
 */
export async function requireRsvClubSyncIfLinked(space: {
  rsvClubIntegrationEnabled?: boolean;
  rsvClubSpaceId?: string;
}): Promise<boolean> {
  if (!isRsvClubLinkedSpace(space)) {
    return false;
  }
  if (!isRedisConfigured()) {
    throw new RsvClubSyncError(
      formatRsvClubReservationSyncError(
        RSV_CLUB_SYNC_CAUSE_SETTINGS_UNAVAILABLE,
      ),
    );
  }
  if (!(await isRsvClubIntegrationEnabled())) {
    throw new RsvClubSyncError(
      formatRsvClubReservationSyncError(RSV_CLUB_SYNC_CAUSE_PLATFORM_OFF),
    );
  }
  return true;
}

export async function createSyncedRsvClubReservation(input: {
  clubSpaceId: string;
  dateKey: string;
  time: string;
  partySize: number;
  guestNickname: string;
  contactPhone: string;
  /** RSVD reservation record id for Club unique booker email. */
  partnerKey?: string;
  /** Catchtable exception: skip Club lead-day window. */
  ignoreLeadDays?: boolean;
}): Promise<string> {
  if (!isRsvClubApiConfigured()) {
    throw new RsvClubSyncError(
      formatRsvClubReservationSyncError(RSV_CLUB_SYNC_CAUSE_API_UNCONFIGURED),
    );
  }
  const created = await createRsvClubPartnerReservation({
    spaceId: input.clubSpaceId.trim(),
    date: input.dateKey.trim(),
    startTime: input.time.trim(),
    guestName: formatRsvClubSyncedGuestName(input.guestNickname),
    guestPhone: input.contactPhone.trim(),
    guestCount: Math.floor(Number(input.partySize) || 1),
    ...(input.partnerKey ? { partnerKey: input.partnerKey } : {}),
    ...(input.ignoreLeadDays ? { ignoreLeadDays: true } : {}),
  });
  if (!created.ok) {
    // Log Club detail server-side; clients only see a short cause summary.
    console.error(
      "createSyncedRsvClubReservation failed",
      created.status,
      created.error,
    );
    throw new RsvClubSyncError(
      formatRsvClubReservationSyncError(
        summarizeRsvClubReservationSyncCause({
          status: created.status,
          clubError: created.error,
          timedOut: created.timedOut,
          unreachable: created.unreachable,
          missingReservationId: created.missingReservationId,
        }),
      ),
    );
  }
  return created.reservation.id;
}

export async function cancelSyncedRsvClubReservation(
  clubReservationId: string,
): Promise<void> {
  const id = clubReservationId.trim();
  if (!id) {
    return;
  }
  if (!isRsvClubApiConfigured()) {
    throw new RsvClubSyncError(RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR);
  }
  const cancelled = await cancelRsvClubPartnerReservation(id);
  if (!cancelled.ok) {
    // Already gone on Club: treat as success so RSVD cancel can finish.
    if (cancelled.status === 404) {
      return;
    }
    console.error(
      "cancelSyncedRsvClubReservation failed",
      cancelled.status,
      cancelled.error,
    );
    throw new RsvClubSyncError(RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR);
  }
}
