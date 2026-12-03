import { NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/app-origin";
import { issueCandidateInviteToken } from "@/lib/candidate-invite-token";
import { getRedis } from "@/lib/redis";
import { routes } from "@/lib/routes";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

const ISSUE_MAX_PER_HOUR = 60;
const ISSUE_WINDOW_SECONDS = 60 * 60;

/** Issue a 5-minute invite token (+ the URL the QR should encode). */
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
    const rateKey = `rsvd:candidate-invite:issue-rate:${auth.email}`;
    const count = await redis.incr(rateKey);
    if (count === 1) {
      await redis.expire(rateKey, ISSUE_WINDOW_SECONDS);
    }
    if (count > ISSUE_MAX_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const { token, ttlSeconds } = await issueCandidateInviteToken(auth.email);
    const url = `${getAppOrigin(request)}${routes.candidateInvite(token)}`;
    return NextResponse.json(
      { ok: true, url, ttlSeconds },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("space candidates invite-token POST failed", error);
    return NextResponse.json(
      { ok: false, error: "QR 코드를 만들지 못했습니다." },
      { status: 500 },
    );
  }
}
