/**
 * Google Calendar adapter for 구글캘린더 연동 (server only).
 *
 * Auth: a Google service account. Owners share their calendar with it
 * (“변경 후 모든 일정 세부정보 확인”) and give us the Calendar ID. No per-user OAuth.
 *
 * Env: GOOGLE_CALENDAR_SERVICE_ACCOUNT_JSON — the service-account key file
 * contents (needs `client_email` + `private_key`).
 *
 * Events use deterministic ids derived from (reservation, date, time), so
 * re-syncing is idempotent and a cancel can delete without a stored id map.
 */

import { createHash, createSign } from "node:crypto";
import { after } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  googleCalendarEventTimes,
  googleCalendarEventTitle,
} from "@/domain/google-calendar";
import { getRedis } from "@/lib/redis";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const REQUEST_TIMEOUT_MS = 8_000;
const LINK_PREFIX = "rsvd:google-calendar:link:";
const TIME_ZONE = "Asia/Seoul";

type ServiceAccount = { clientEmail: string; privateKey: string };

let cachedServiceAccount: { raw: string; value: ServiceAccount | null } | null =
  null;

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT_JSON?.trim() ?? "";
  if (cachedServiceAccount && cachedServiceAccount.raw === raw) {
    return cachedServiceAccount.value;
  }
  if (!raw) {
    cachedServiceAccount = { raw, value: null };
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as {
      client_email?: unknown;
      private_key?: unknown;
    };
    if (
      typeof parsed.client_email !== "string" ||
      typeof parsed.private_key !== "string"
    ) {
      cachedServiceAccount = { raw, value: null };
      return null;
    }
    const value: ServiceAccount = {
      clientEmail: parsed.client_email.trim(),
      // Tolerate a double-escaped key pasted into an env UI.
      privateKey: parsed.private_key.replace(/\\n/g, "\n"),
    };
    cachedServiceAccount = { raw, value };
    return value;
  } catch {
    cachedServiceAccount = { raw, value: null };
    return null;
  }
}

export function isGoogleCalendarConfigured(): boolean {
  return readServiceAccount() !== null;
}

/** The address owners must share their calendar with (null when unconfigured). */
export function getGoogleCalendarServiceAccountEmail(): string | null {
  return readServiceAccount()?.clientEmail ?? null;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

let cachedToken: { value: string; expiresAtMs: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAtMs - 60_000 > Date.now()) {
    return cachedToken.value;
  }
  const account = readServiceAccount();
  if (!account) {
    throw new Error("Google Calendar service account is not configured.");
  }
  const issuedAt = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
  )}.${base64Url(
    JSON.stringify({
      iss: account.clientEmail,
      scope: CALENDAR_SCOPE,
      aud: TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  )}`;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.privateKey);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64Url(signature)}`,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Google token request failed (${response.status}).`);
  }
  const body = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!body.access_token) {
    throw new Error("Google token response had no access_token.");
  }
  cachedToken = {
    value: body.access_token,
    expiresAtMs: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
  return body.access_token;
}

async function calendarFetch(
  path: string,
  init: { method: string; body?: unknown },
): Promise<Response> {
  const token = await getAccessToken();
  return fetch(`${CALENDAR_API}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export type GoogleCalendarAccessCheck =
  | { ok: true }
  | { ok: false; reason: "invalid" | "unavailable" };

/**
 * Can the service account write to this calendar? Subscribes the shared
 * calendar to the service account's list and reads the granted role.
 */
export async function checkGoogleCalendarAccess(
  calendarId: string,
): Promise<GoogleCalendarAccessCheck> {
  if (!isGoogleCalendarConfigured()) {
    return { ok: false, reason: "unavailable" };
  }
  try {
    let response = await calendarFetch("/users/me/calendarList", {
      method: "POST",
      body: { id: calendarId },
    });
    if (response.status === 409) {
      // Already subscribed — read the existing entry instead.
      response = await calendarFetch(
        `/users/me/calendarList/${encodeURIComponent(calendarId)}`,
        { method: "GET" },
      );
    }
    if (response.status === 400 || response.status === 403 || response.status === 404) {
      return { ok: false, reason: "invalid" };
    }
    if (!response.ok) {
      console.error("Google calendar access check failed", response.status);
      return { ok: false, reason: "unavailable" };
    }
    const entry = (await response.json()) as { accessRole?: string };
    return entry.accessRole === "owner" || entry.accessRole === "writer"
      ? { ok: true }
      : { ok: false, reason: "invalid" };
  } catch (error) {
    console.error("Google calendar access check error", error);
    return { ok: false, reason: "unavailable" };
  }
}

export type GoogleCalendarLink = { calendarId: string; linkedAt: string };

function linkKey(email: string): string {
  return `${LINK_PREFIX}${normalizeEmail(email)}`;
}

export async function getGoogleCalendarLink(
  email: string,
): Promise<GoogleCalendarLink | null> {
  const stored = await getRedis().get<GoogleCalendarLink>(linkKey(email));
  return stored && typeof stored.calendarId === "string" && stored.calendarId
    ? stored
    : null;
}

export async function saveGoogleCalendarLink(
  email: string,
  calendarId: string,
): Promise<GoogleCalendarLink> {
  const link: GoogleCalendarLink = {
    calendarId,
    linkedAt: new Date().toISOString(),
  };
  await getRedis().set(linkKey(email), link);
  return link;
}

export async function clearGoogleCalendarLink(email: string): Promise<void> {
  await getRedis().del(linkKey(email));
}

/** Calendar event ids allow [a-v0-9] only; hex digits fit. */
function reservationEventId(
  recordId: string,
  dateKey: string,
  time: string,
): string {
  const digest = createHash("sha256")
    .update(`${recordId}|${dateKey.trim()}|${time.trim()}`)
    .digest("hex");
  return `rsvd${digest.slice(0, 40)}`;
}

export type ReservationCalendarEventInput = {
  recordId: string;
  spaceName: string;
  guestNickname: string;
  dateKey: string;
  time: string;
  partySize: number | null | undefined;
};

/** Create (or restore/update) the event for one approved reservation. */
export async function upsertReservationEvent(
  calendarId: string,
  input: ReservationCalendarEventInput,
): Promise<boolean> {
  const times = googleCalendarEventTimes(input.dateKey, input.time);
  if (!times) {
    return false;
  }
  const id = reservationEventId(input.recordId, input.dateKey, input.time);
  const event = {
    summary: googleCalendarEventTitle({
      spaceName: input.spaceName,
      nickname: input.guestNickname,
      partySize: input.partySize,
    }),
    start: { dateTime: times.start, timeZone: TIME_ZONE },
    end: { dateTime: times.end, timeZone: TIME_ZONE },
    status: "confirmed",
  };
  const encodedCalendar = encodeURIComponent(calendarId);
  const created = await calendarFetch(`/calendars/${encodedCalendar}/events`, {
    method: "POST",
    body: { id, ...event },
  });
  if (created.ok) {
    return true;
  }
  if (created.status === 409) {
    // Same id seen before (re-sync, or re-booked after a delete): restore.
    const patched = await calendarFetch(
      `/calendars/${encodedCalendar}/events/${id}`,
      { method: "PATCH", body: event },
    );
    return patched.ok;
  }
  console.error("Google calendar event insert failed", created.status);
  return false;
}

/** Remove the event for a reservation slot. A missing event counts as done. */
export async function deleteReservationEvent(
  calendarId: string,
  input: { recordId: string; dateKey: string; time: string },
): Promise<boolean> {
  const id = reservationEventId(input.recordId, input.dateKey, input.time);
  const response = await calendarFetch(
    `/calendars/${encodeURIComponent(calendarId)}/events/${id}`,
    { method: "DELETE" },
  );
  if (response.ok || response.status === 404 || response.status === 410) {
    return true;
  }
  console.error("Google calendar event delete failed", response.status);
  return false;
}

/**
 * Run work after the response is sent (never blocks approve/cancel, never
 * throws). Falls back to a detached run outside a request scope.
 */
export function runAfterResponse(task: () => Promise<void>): void {
  const safe = async () => {
    try {
      await task();
    } catch (error) {
      // Silent by product choice: the reservation itself must not fail.
      console.error("google calendar sync failed", error);
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
}

/** Approved reservation → event on the owner's linked calendar (if any). */
export async function syncApprovedReservationToCalendar(
  input: ReservationCalendarEventInput & { adminEmail: string },
): Promise<void> {
  const link = await getGoogleCalendarLink(input.adminEmail);
  if (!link || !isGoogleCalendarConfigured()) {
    return;
  }
  await upsertReservationEvent(link.calendarId, input);
}

/** Cancelled reservation → delete its event from the owner's calendar. */
export async function removeReservationFromCalendar(input: {
  adminEmail: string;
  recordId: string;
  dateKey: string;
  time: string;
}): Promise<void> {
  const link = await getGoogleCalendarLink(input.adminEmail);
  if (!link || !isGoogleCalendarConfigured()) {
    return;
  }
  await deleteReservationEvent(link.calendarId, input);
}
