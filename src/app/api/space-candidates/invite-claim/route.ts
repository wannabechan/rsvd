import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { claimCandidateInvite } from "@/lib/candidate-invite-claim";
import { getRedis } from "@/lib/redis";
import { routes } from "@/lib/routes";
import { requireSessionUser } from "@/lib/session";
import { buildAuthUser, isUserStoreConfigured } from "@/lib/user-store";

const CLAIM_MAX_PER_HOUR = 30;
const CLAIM_WINDOW_SECONDS = 60 * 60;

/** Signed-in owner resolves a scanned QR (see candidate-invite-claim). */
export async function POST(request: Request) {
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

    const redis = getRedis();
    const rateKey = `rsvd:candidate-invite:claim-rate:${auth.email}`;
    const count = await redis.incr(rateKey);
    if (count === 1) {
      await redis.expire(rateKey, CLAIM_WINDOW_SECONDS);
    }
    if (count > CLAIM_MAX_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const body = (await request.json()) as { token?: unknown };
    const token = typeof body.token === "string" ? body.token : "";

    const result = await claimCandidateInvite(token, auth.email);
    if (result.changed) {
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.adminUsers);
      revalidatePath(routes.spaceList);
    }

    const user = await buildAuthUser(auth.email);
    return NextResponse.json(
      { ok: true, outcome: result.outcome, user },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("space candidates invite-claim POST failed", error);
    return NextResponse.json(
      { ok: false, error: "초대를 처리하지 못했습니다." },
      { status: 500 },
    );
  }
}
