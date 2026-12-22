import { NextResponse } from "next/server";
import { unauthorizedCronResponse } from "@/lib/cron-auth";
import { isRedisConfigured } from "@/lib/redis";
import { sendTodayReservationReminders } from "@/lib/reservation-reminder-sms";

/**
 * Daily 09:50 (Asia/Seoul) cron — see vercel.json.
 * Requires CRON_SECRET (`Authorization: Bearer …`).
 * Catchtable-analyze bookings are omitted from the day-of reminder SMS.
 */
export async function GET(request: Request) {
  const unauthorized = unauthorizedCronResponse(request);
  if (unauthorized) {
    return unauthorized;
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
