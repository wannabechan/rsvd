/**
 * Server-to-server client for RSV Club (rsvclub2) partner APIs.
 */

import {
  parseRsvClubSpaceOptions,
  RSV_CLUB_SPACE_CONFIG_ERROR,
  RSV_CLUB_SPACE_LIST_ERROR,
  type RsvClubSpaceOption,
} from "@/domain/rsvclub-integration";
import { parseClubAvailableByDate } from "@/domain/reservation-availability";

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

/** Active RSV Club spaces for admin linking (가나다순). */
export async function fetchRsvClubActiveSpaces(): Promise<
  | { ok: true; spaces: RsvClubSpaceOption[] }
  | { ok: false; error: string; status?: number }
> {
  const config = getRsvClubApiConfig();
  if (!config.ok) {
    return { ok: false, error: config.error, status: 503 };
  }

  try {
    const response = await fetch(
      `${config.baseUrl}/api/partner/rsvd/spaces`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.secret}`,
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      spaces?: unknown;
      error?: string;
    } | null;
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error ?? RSV_CLUB_SPACE_LIST_ERROR,
        status: response.status,
      };
    }
    return { ok: true, spaces: parseRsvClubSpaceOptions(data.spaces) };
  } catch (error) {
    console.error("fetchRsvClubActiveSpaces failed", error);
    return { ok: false, error: RSV_CLUB_SPACE_LIST_ERROR, status: 502 };
  }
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
  | { ok: true; availableByDate: Record<string, string[]> }
  | { ok: false; error: string; status?: number }
> {
  const config = getRsvClubApiConfig();
  if (!config.ok) {
    return { ok: false, error: config.error, status: 503 };
  }
  const id = clubSpaceId.trim();
  if (!id) {
    return { ok: false, error: "RSV Club 매장 ID가 필요합니다.", status: 400 };
  }

  try {
    const params = new URLSearchParams({
      from: fromDateKey,
      to: toDateKey,
    });
    const response = await fetch(
      `${config.baseUrl}/api/partner/rsvd/spaces/${encodeURIComponent(id)}/availability?${params}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.secret}`,
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      availableByDate?: unknown;
      error?: string;
    } | null;
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error ?? "RSV Club 예약 현황을 불러오지 못했습니다.",
        status: response.status,
      };
    }
    return {
      ok: true,
      availableByDate: parseClubAvailableByDate(data.availableByDate),
    };
  } catch (error) {
    console.error("fetchRsvClubSpaceAvailability failed", error);
    return {
      ok: false,
      error: "RSV Club 예약 현황을 불러오지 못했습니다.",
      status: 502,
    };
  }
}
