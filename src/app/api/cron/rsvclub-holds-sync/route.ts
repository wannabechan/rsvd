import { NextResponse } from "next/server";
import { unauthorizedCronResponse } from "@/lib/cron-auth";
import { isRedisConfigured } from "@/lib/redis";
import { syncAllLinkedRsvClubHoldsCaches } from "@/lib/rsvclub-holds-store";

/**
 * Background Club-native holds cache refresh (all linked stores).
 * Keeps past snapshots without requiring the owner calendar to be open.
 * Schedules: every 6h + 00:05 Asia/Seoul — see vercel.json.
 * Requires CRON_SECRET (`Authorization: Bearer …`).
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
    const result = await syncAllLinkedRsvClubHoldsCaches();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("rsvclub holds sync cron failed", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
