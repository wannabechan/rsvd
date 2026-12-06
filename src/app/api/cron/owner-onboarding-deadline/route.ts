import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { unauthorizedCronResponse } from "@/lib/cron-auth";
import { runOwnerOnboardingDeadlineDemotions } from "@/lib/owner-onboarding-auto-demotion";
import { isRedisConfigured } from "@/lib/redis";
import { routes } from "@/lib/routes";

/**
 * Daily auto-demotion for owners who unlocked via invite but never
 * completed ≥1 store before the channel deadline (ID 30d / QR 14d).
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
    const summary = await runOwnerOnboardingDeadlineDemotions();
    if (summary.demoted.length > 0) {
      revalidatePath(routes.adminUsers);
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.adminSpaceCandidates);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.owner);
    }
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("owner onboarding deadline cron failed", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
