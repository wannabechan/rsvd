import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isValidLoginCode, normalizeEmail } from "@/domain/auth";
import { setCatalogUserGrade } from "@/lib/admin-catalog";
import { completeOwnerVerifyOnCandidates } from "@/lib/admin-space-candidates";
import { getRedis } from "@/lib/redis";
import { routes } from "@/lib/routes";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  isUserStoreConfigured,
  markOwnerVerified,
} from "@/lib/user-store";

const OWNER_VERIFY_MAX_FAILS = 10;
const OWNER_VERIFY_WINDOW_SECONDS = 15 * 60;

function ownerVerifyAttemptKey(email: string): string {
  return `rsvd:owner-verify-fails:${normalizeEmail(email)}`;
}

export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "프로필 저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as { code?: string };
    const code = typeof body.code === "string" ? body.code.trim() : "";

    if (!isValidLoginCode(code)) {
      return NextResponse.json(
        { ok: false, error: "인증 코드 6자리를 입력해 주세요." },
        { status: 400 },
      );
    }

    const attemptKey = ownerVerifyAttemptKey(auth.email);
    const redis = getRedis();
    const priorFails = Number((await redis.get<number | string>(attemptKey)) ?? 0);
    if (Number.isFinite(priorFails) && priorFails >= OWNER_VERIFY_MAX_FAILS) {
      return NextResponse.json(
        { ok: false, error: "시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const completed = await completeOwnerVerifyOnCandidates(auth.email, code);
    if (!completed) {
      const fails = await redis.incr(attemptKey);
      if (fails === 1) {
        await redis.expire(attemptKey, OWNER_VERIFY_WINDOW_SECONDS);
      }
      return NextResponse.json(
        { ok: false, error: "유효한 인증코드가 아닙니다." },
        { status: 400 },
      );
    }

    await redis.del(attemptKey);

    await markOwnerVerified(auth.email, { source: "id-invite" });
    await setCatalogUserGrade(auth.email, "owner");
    revalidatePath(routes.adminSpaceCandidates);
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminUsers);
    revalidatePath(routes.spaceList);

    const user = await buildAuthUser(auth.email);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    console.error("owner-verify POST failed", error);
    return NextResponse.json(
      { ok: false, error: "사장님 인증에 실패했습니다." },
      { status: 500 },
    );
  }
}
