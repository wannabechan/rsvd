import { NextResponse } from "next/server";
import {
  GOOGLE_CALENDAR_INVALID_MESSAGE,
  GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE,
  isGoogleCalendarEligible,
  normalizeGoogleCalendarId,
} from "@/domain/google-calendar";
import {
  checkGoogleCalendarAccess,
  clearGoogleCalendarLink,
  getGoogleCalendarLink,
  getGoogleCalendarServiceAccountEmail,
  runAfterResponse,
  saveGoogleCalendarLink,
} from "@/lib/google-calendar";
import {
  backfillUpcomingReservationsToCalendar,
  removeUpcomingReservationsFromCalendar,
} from "@/lib/google-calendar-sync";
import { getRedis } from "@/lib/redis";
import { requireOwnerSession, requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

const SAVE_MAX_PER_HOUR = 20;
const SAVE_WINDOW_SECONDS = 60 * 60;

function notEligibleResponse() {
  return NextResponse.json(
    { ok: false, error: "구글캘린더 연동을 사용할 수 없는 계정입니다." },
    { status: 403 },
  );
}

/** Current link + the address owners must share their calendar with. */
export async function GET() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (
      !isGoogleCalendarEligible({
        email: auth.email,
        ownerVerified: auth.user.ownerVerified,
      })
    ) {
      return NextResponse.json({ ok: true, eligible: false });
    }
    const link = await getGoogleCalendarLink(auth.email);
    return NextResponse.json(
      {
        ok: true,
        eligible: true,
        calendarId: link?.calendarId ?? "",
        serviceAccountEmail: getGoogleCalendarServiceAccountEmail() ?? "",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("profile google-calendar GET failed", error);
    return NextResponse.json(
      { ok: false, error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE },
      { status: 500 },
    );
  }
}

/** Validate a Calendar ID against Google, then link it. */
export async function PUT(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    if (
      !isGoogleCalendarEligible({
        email: auth.email,
        ownerVerified: auth.user.ownerVerified,
      })
    ) {
      return notEligibleResponse();
    }

    const redis = getRedis();
    const rateKey = `rsvd:google-calendar:save-rate:${auth.email}`;
    const count = await redis.incr(rateKey);
    if (count === 1) {
      await redis.expire(rateKey, SAVE_WINDOW_SECONDS);
    }
    if (count > SAVE_MAX_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const body = (await request.json()) as { calendarId?: unknown };
    const calendarId = normalizeGoogleCalendarId(body.calendarId);
    if (!calendarId) {
      return NextResponse.json(
        { ok: false, reason: "invalid", error: GOOGLE_CALENDAR_INVALID_MESSAGE },
        { status: 422 },
      );
    }

    const access = await checkGoogleCalendarAccess(calendarId);
    if (!access.ok) {
      return access.reason === "invalid"
        ? NextResponse.json(
            {
              ok: false,
              reason: "invalid",
              error: GOOGLE_CALENDAR_INVALID_MESSAGE,
            },
            { status: 422 },
          )
        : NextResponse.json(
            {
              ok: false,
              reason: "unavailable",
              error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE,
            },
            { status: 503 },
          );
    }

    const previous = await getGoogleCalendarLink(auth.email);
    await saveGoogleCalendarLink(auth.email, calendarId);

    // Heavy work stays off the request: drop events from a replaced
    // calendar, then add the already-approved upcoming reservations.
    runAfterResponse(async () => {
      if (previous && previous.calendarId !== calendarId) {
        await removeUpcomingReservationsFromCalendar(
          auth.email,
          previous.calendarId,
        );
      }
      await backfillUpcomingReservationsToCalendar(auth.email, calendarId);
    });

    return NextResponse.json({ ok: true, calendarId });
  } catch (error) {
    console.error("profile google-calendar PUT failed", error);
    return NextResponse.json(
      {
        ok: false,
        reason: "unavailable",
        error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE,
      },
      { status: 500 },
    );
  }
}

/** Unlink and take rsvd's upcoming events off the calendar. */
export async function DELETE() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    if (
      !isGoogleCalendarEligible({
        email: auth.email,
        ownerVerified: auth.user.ownerVerified,
      })
    ) {
      return notEligibleResponse();
    }

    const previous = await getGoogleCalendarLink(auth.email);
    await clearGoogleCalendarLink(auth.email);
    if (previous) {
      runAfterResponse(() =>
        removeUpcomingReservationsFromCalendar(auth.email, previous.calendarId),
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("profile google-calendar DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: GOOGLE_CALENDAR_UNAVAILABLE_MESSAGE },
      { status: 500 },
    );
  }
}
