/**
 * Browser adapter for the 구글캘린더 연동 API.
 */

import {
  GOOGLE_CALENDAR_INVALID_MESSAGE,
  GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE,
} from "@/domain/google-calendar";

export type GoogleCalendarState =
  | { eligible: false }
  | {
      eligible: true;
      calendarId: string;
      /** Address owners must share their calendar with. */
      serviceAccountEmail: string;
    };

export async function fetchGoogleCalendarState(): Promise<GoogleCalendarState | null> {
  try {
    const response = await fetch("/api/profile/google-calendar", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = (await response.json()) as {
      ok?: boolean;
      eligible?: boolean;
      calendarId?: string;
      serviceAccountEmail?: string;
    };
    if (!response.ok || !data.ok) {
      return null;
    }
    return data.eligible
      ? {
          eligible: true,
          calendarId: data.calendarId ?? "",
          serviceAccountEmail: data.serviceAccountEmail ?? "",
        }
      : { eligible: false };
  } catch {
    return null;
  }
}

export type GoogleCalendarSaveResult =
  | { ok: true; calendarId: string }
  | { ok: false; error: string };

export async function saveGoogleCalendarId(
  calendarId: string,
): Promise<GoogleCalendarSaveResult> {
  try {
    const response = await fetch("/api/profile/google-calendar", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ calendarId }),
    });
    const data = (await response.json()) as {
      ok?: boolean;
      calendarId?: string;
      reason?: string;
      error?: string;
    };
    if (response.ok && data.ok && data.calendarId) {
      return { ok: true, calendarId: data.calendarId };
    }
    return {
      ok: false,
      error:
        data.reason === "invalid"
          ? GOOGLE_CALENDAR_INVALID_MESSAGE
          : data.error || GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE,
    };
  } catch {
    return { ok: false, error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE };
  }
}

export async function clearGoogleCalendarId(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  try {
    const response = await fetch("/api/profile/google-calendar", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = (await response.json()) as { ok?: boolean; error?: string };
    return response.ok && data.ok
      ? { ok: true }
      : { ok: false, error: data.error || GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE };
  } catch {
    return { ok: false, error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE };
  }
}
