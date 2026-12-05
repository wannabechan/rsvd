import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { purgeExpiredDeactivatedSpaces } from "@/lib/admin-catalog";
import { unauthorizedCronResponse } from "@/lib/cron-auth";
import { isRedisConfigured } from "@/lib/redis";
import { purgeReservationChatsForSpace } from "@/lib/reservation-request-store";
import { routes } from "@/lib/routes";

/**
 * Daily purge of owner-demotion deactivated stores past the 30-day window.
 * See vercel.json. Requires CRON_SECRET (`Authorization: Bearer …`).
 */
export async function GET(request: Request) {
  const unauthorized = unauthorizedCronResponse(request);
  if (unauthorized) {
    return unauthorized;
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
