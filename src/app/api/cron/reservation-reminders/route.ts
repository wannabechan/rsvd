import { NextResponse } from "next/server";
import { timingSafeStringEqual } from "@/lib/otp-core";
import { isRedisConfigured } from "@/lib/redis";
import { sendTodayReservationReminders } from "@/lib/reservation-reminder-sms";

/**
 * Daily 09:50 (Asia/Seoul) cron — see vercel.json.
 * When CRON_SECRET is set, Vercel sends it as `Authorization: Bearer …`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const header = request.headers.get("authorization") ?? "";
    if (!timingSafeStringEqual(header, `Bearer ${secret}`)) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  }

  if (!isRedisConfigured()) {
    return NextResponse.json(
      { ok: false, error: "reservation store is not configured" },
      { status: 503 },
    );
  }

  try {
    const result = await sendTodayReservationReminders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("reservation reminder cron failed", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
