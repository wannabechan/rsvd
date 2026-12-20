/**
 * Server-to-server client for RSV Club (rsvclub2) partner APIs.
 */

import {
  parseRsvClubSpaceOptions,
  RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
  RSV_CLUB_RESERVATION_SYNC_ERROR,
  RSV_CLUB_SPACE_CONFIG_ERROR,
  RSV_CLUB_SPACE_LIST_ERROR,
  type RsvClubSpaceOption,
} from "@/domain/rsvclub-integration";
import {
  parseRsvClubNativeHolds,
  type RsvClubNativeHold,
} from "@/domain/rsvclub-holds";
import {
  parseClubAvailableByDate,
  parseClubBlockedByDate,
} from "@/domain/reservation-availability";

export type CreateRsvClubPartnerReservationInput = {
  spaceId: string;
  date: string;
  startTime: string;
  guestName: string;
  guestPhone: string;
  guestCount: number;
  additionalComments?: string;
  /** RSVD reservation record id — unique Club booker key. */
  partnerKey?: string;
  /** Catchtable exception: Club skips reservationLeadDays. */
  ignoreLeadDays?: boolean;
};

export type CreateRsvClubPartnerReservationResult = {
  id: string;
  spaceId: string;
  date: string;
  startTime: string;
  guestCount: number;
  createdAt: string;
};

/** Bound hung Club partner calls so RSVD approve/cancel/calendar stay responsive. */
const PARTNER_FETCH_TIMEOUT_MS = 12_000;

function getRsvClubApiConfig():
  | { ok: true; baseUrl: string; secret: string }
  | { ok: false; error: string } {
  const baseUrl = process.env.RSVCLUB_API_BASE_URL?.trim().replace(/\/$/, "");
  const secret = process.env.RSVCLUB_INTEGRATION_SECRET?.trim();
  if (!baseUrl || !secret) {
    return { ok: false, error: RSV_CLUB_SPACE_CONFIG_ERROR };
  }
  return { ok: true, baseUrl, secret };
}

export function isRsvClubApiConfigured(): boolean {
  return getRsvClubApiConfig().ok;
}

type PartnerJson =
  | { ok: true; data: Record<string, unknown>; status: number }
  | {
      ok: false;
      error: string;
      status: number;
      timedOut?: boolean;
      unreachable?: boolean;
    };

async function partnerFetchJson(
  path: string,
  init: {
    method?: "GET" | "POST";
    body?: unknown;
    fallbackError: string;
  },
): Promise<PartnerJson> {
  const config = getRsvClubApiConfig();
  if (!config.ok) {
    return { ok: false, error: config.error, status: 503 };
  }

  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${config.secret}`,
        Accept: "application/json",
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
      },
      ...(init.body !== undefined
        ? { body: JSON.stringify(init.body) }
        : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(PARTNER_FETCH_TIMEOUT_MS),
    });
    const data = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!response.ok || !data || data.ok !== true) {
      const error =
        typeof data?.error === "string" && data.error.trim()
          ? data.error
          : init.fallbackError;
      return { ok: false, error, status: response.status };
    }
    return { ok: true, data, status: response.status };
  } catch (error) {
    console.error(`rsvclub partner ${path} failed`, error);
    const timedOut =
      (error instanceof Error && error.name === "TimeoutError") ||
      (error instanceof Error && error.name === "AbortError");
    return {
      ok: false,
      error: init.fallbackError,
      status: 502,
      timedOut,
      unreachable: !timedOut,
    };
  }
}

/** Active RSV Club spaces for admin linking (가나다순). */
export async function fetchRsvClubActiveSpaces(): Promise<
  | { ok: true; spaces: RsvClubSpaceOption[] }
  | { ok: false; error: string; status?: number }
> {
  const result = await partnerFetchJson("/api/partner/rsvd/spaces", {
    fallbackError: RSV_CLUB_SPACE_LIST_ERROR,
  });
  if (!result.ok) {
    return result;
  }
  return {
    ok: true,
    spaces: parseRsvClubSpaceOptions(result.data.spaces),
  };
}

export async function resolveRsvClubSpaceById(
  spaceId: string,
): Promise<
  | { ok: true; space: RsvClubSpaceOption }
  | { ok: false; error: string; status?: number }
> {
  const list = await fetchRsvClubActiveSpaces();
  if (!list.ok) {
    return list;
  }
  const matched = list.spaces.find((space) => space.id === spaceId);
  if (!matched) {
    return {
      ok: false,
      error: "선택한 RSV Club 매장을 찾을 수 없습니다.",
      status: 404,
    };
  }
  return { ok: true, space: matched };
}

/** Linked Club store available start times by date for RSVD close merge. */
export async function fetchRsvClubSpaceAvailability(
  clubSpaceId: string,
  fromDateKey: string,
  toDateKey: string,
): Promise<
  | {
      ok: true;
      availableByDate: Record<string, string[]>;
      blockedByDate: ReturnType<typeof parseClubBlockedByDate>;
    }
  | { ok: false; error: string; status?: number }
> {
  const id = clubSpaceId.trim();
  if (!id) {
    return { ok: false, error: "RSV Club 매장 ID가 필요합니다.", status: 400 };
  }

  const params = new URLSearchParams({
    from: fromDateKey,
    to: toDateKey,
  });
  const result = await partnerFetchJson(
    `/api/partner/rsvd/spaces/${encodeURIComponent(id)}/availability?${params}`,
    { fallbackError: "RSV Club 예약 현황을 불러오지 못했습니다." },
  );
  if (!result.ok) {
    return result;
  }
  return {
    ok: true,
    availableByDate: parseClubAvailableByDate(result.data.availableByDate),
    blockedByDate: parseClubBlockedByDate(result.data.blockedByDate),
  };
}

/** Club-native occupying holds for owner calendar (excludes source=rsvd). */
export async function fetchRsvClubSpaceHolds(
  clubSpaceId: string,
  fromDateKey: string,
  toDateKey: string,
  meta: { spaceId: string; spaceName: string },
): Promise<
  | { ok: true; holds: RsvClubNativeHold[] }
  | { ok: false; error: string; status?: number }
> {
  const id = clubSpaceId.trim();
  if (!id) {
    return { ok: false, error: "RSV Club 매장 ID가 필요합니다.", status: 400 };
  }

  const params = new URLSearchParams({
    from: fromDateKey,
    to: toDateKey,
  });
  const result = await partnerFetchJson(
    `/api/partner/rsvd/spaces/${encodeURIComponent(id)}/holds?${params}`,
    { fallbackError: "RSV Club 예약 목록을 불러오지 못했습니다." },
  );
  if (!result.ok) {
    return result;
  }
  return {
    ok: true,
    holds: parseRsvClubNativeHolds(result.data.holds, meta),
  };
}

/** Create Club reservation after RSVD approve / admin-register. */
export async function createRsvClubPartnerReservation(
  input: CreateRsvClubPartnerReservationInput,
): Promise<
  | { ok: true; reservation: CreateRsvClubPartnerReservationResult }
  | {
      ok: false;
      error: string;
      status?: number;
      timedOut?: boolean;
      unreachable?: boolean;
      missingReservationId?: boolean;
    }
> {
  const result = await partnerFetchJson("/api/partner/rsvd/reservations", {
    method: "POST",
    body: {
      spaceId: input.spaceId,
      date: input.date,
      startTime: input.startTime,
      guestName: input.guestName,
      guestPhone: input.guestPhone,
      guestCount: input.guestCount,
      ...(input.additionalComments
        ? { additionalComments: input.additionalComments }
        : {}),
      ...(input.partnerKey ? { partnerKey: input.partnerKey } : {}),
      ...(input.ignoreLeadDays ? { ignoreLeadDays: true } : {}),
    },
    fallbackError: RSV_CLUB_RESERVATION_SYNC_ERROR,
  });
  if (!result.ok) {
    return result;
  }
  const reservation = result.data.reservation as
    | CreateRsvClubPartnerReservationResult
    | undefined;
  if (!reservation?.id) {
    return {
      ok: false,
      error: RSV_CLUB_RESERVATION_SYNC_ERROR,
      status: result.status,
      missingReservationId: true,
    };
  }
  return { ok: true, reservation };
}

/** Cancel Club reservation by stored Club id before RSVD cancel-done. */
export async function cancelRsvClubPartnerReservation(
  reservationId: string,
): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const id = reservationId.trim();
  if (!id) {
    return { ok: false, error: "RSV Club 예약 ID가 필요합니다.", status: 400 };
  }

  const result = await partnerFetchJson(
    `/api/partner/rsvd/reservations/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
      fallbackError: RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
    },
  );
  if (!result.ok) {
    return result;
  }
  return { ok: true };
}
