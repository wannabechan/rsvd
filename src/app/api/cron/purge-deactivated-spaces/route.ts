import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { purgeExpiredDeactivatedSpaces } from "@/lib/admin-catalog";
import { timingSafeStringEqual } from "@/lib/otp-core";
import { isRedisConfigured } from "@/lib/redis";
import { purgeReservationChatsForSpace } from "@/lib/reservation-request-store";
import { routes } from "@/lib/routes";

/**
 * Daily purge of owner-demotion deactivated stores past the 30-day window.
 * See vercel.json. When CRON_SECRET is set, Vercel sends `Authorization: Bearer …`.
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
      { ok: false, error: "catalog store is not configured" },
      { status: 503 },
    );
  }

  try {
    const { purgedIds } = await purgeExpiredDeactivatedSpaces();
    for (const spaceId of purgedIds) {
      await purgeReservationChatsForSpace(spaceId);
    }
    if (purgedIds.length > 0) {
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
    }
    return NextResponse.json({
      ok: true,
      purgedCount: purgedIds.length,
      purgedIds,
    });
  } catch (error) {
    console.error("purge deactivated spaces cron failed", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
