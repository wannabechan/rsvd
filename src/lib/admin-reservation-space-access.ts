/**
 * 관리자예약 store ACL: verified owner of the space, or active supervisor.
 * Distinct from resolveStoreOperatorAuth, which does not require ownerVerified.
 */

import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  createEmptySpaceBooking,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import { clampPartySizeWithRsvClubMax } from "@/domain/rsvclub-integration";
import type { AdminSpace } from "@/domain/admin-space";
import type { AuthUser } from "@/domain/auth";
import { isActiveSupervisorForSpace } from "@/lib/store-staff";

export async function actorCanAdminReserveSpace(input: {
  space: Pick<AdminSpace, "id" | "adminEmail">;
  email: string;
  user: Pick<AuthUser, "ownerVerified">;
}): Promise<boolean> {
  const adminEmail = normalizeEmail(input.space.adminEmail);
  const actor = normalizeEmail(input.email);
  const isOwner = Boolean(input.user.ownerVerified && adminEmail === actor);
  if (isOwner) {
    return true;
  }
  return isActiveSupervisorForSpace(input.space.id, actor);
}

export function adminReservationSpaceForbiddenResponse(): NextResponse {
  return NextResponse.json(
    { ok: false, error: "해당 매장에 대한 권한이 없습니다." },
    { status: 403 },
  );
}

/** Booking rules for 관리자예약 slot pickers (empty-booking fallbacks). */
export function bookingFromAdminSpace(space: {
  bookingBufferDays?: number;
  maxBookingDays?: number;
  minPartySize?: number;
  maxPartySize?: number;
  rsvClubIntegrationEnabled?: boolean;
  rsvClubMaxCapacity?: number;
  weeklyHours: SpaceBookingRules["weeklyHours"];
  exceptions?: SpaceBookingRules["exceptions"];
}): SpaceBookingRules {
  const base = createEmptySpaceBooking();
  const minPartySize = Math.max(1, Number(space.minPartySize) || base.minPartySize);
  const maxPartySize = Math.max(
    minPartySize,
    Number(space.maxPartySize) || base.maxPartySize,
  );
  const party = space.rsvClubIntegrationEnabled
    ? clampPartySizeWithRsvClubMax(
        minPartySize,
        maxPartySize,
        space.rsvClubMaxCapacity,
      )
    : { minPartySize, maxPartySize };
  return {
    bookingBufferDays: Number(space.bookingBufferDays) || base.bookingBufferDays,
    maxBookingDays: Number(space.maxBookingDays) || base.maxBookingDays,
    minPartySize: party.minPartySize,
    maxPartySize: party.maxPartySize,
    weeklyHours: space.weeklyHours ?? base.weeklyHours,
    exceptions: space.exceptions ?? [],
  };
}
