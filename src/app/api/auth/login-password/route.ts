import { NextResponse } from "next/server";
import {
  INVALID_PASSWORD_ERROR,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
} from "@/domain/auth";
import { resolveAuthUser } from "@/lib/auth-user";
import { verifyPassword } from "@/lib/password-hash";
import { getRedis } from "@/lib/redis";
import { attachSessionCookie } from "@/lib/session";
import { getPasswordHash, isUserStoreConfigured } from "@/lib/user-store";

const PASSWORD_LOGIN_MAX_FAILS = 10;
const PASSWORD_LOGIN_WINDOW_SECONDS = 15 * 60;

function passwordLoginFailKey(email: string): string {
  return `rsvd:password-login-fails:${normalizeEmail(email)}`;
}

export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "비밀번호 저장소가 아직 연결되지 않았습니다. Vercel Upstash Redis 설정을 확인해 주세요.",
        },
        { status: 503 },
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };
    const email = normalizeEmail(body.email ?? "");
    const password = (body.password ?? "").trim();

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "올바른 이메일을 입력해 주세요." },
        { status: 400 },
      );
    }
    if (!isValidPassword(password)) {
      return NextResponse.json(
        { ok: false, error: "비밀번호는 6자 이상이어야 합니다." },
        { status: 400 },
      );
    }

    const redis = getRedis();
    const failKey = passwordLoginFailKey(email);
    const priorFails = Number((await redis.get<number | string>(failKey)) ?? 0);
    if (Number.isFinite(priorFails) && priorFails >= PASSWORD_LOGIN_MAX_FAILS) {
      return NextResponse.json(
        {
          ok: false,
          error: "로그인 시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.",
        },
        { status: 429 },
      );
    }

    const stored = await getPasswordHash(email);
    if (!stored) {
      return NextResponse.json(
        { ok: false, error: "비밀번호 로그인을 먼저 설정해 주세요." },
        { status: 401 },
      );
    }

    const matched = await verifyPassword(password, stored);
    if (!matched) {
      const fails = await redis.incr(failKey);
      if (fails === 1) {
        await redis.expire(failKey, PASSWORD_LOGIN_WINDOW_SECONDS);
      }
      return NextResponse.json(
        {
          ok: false,
          error: INVALID_PASSWORD_ERROR,
          code: "invalid_password",
        },
        { status: 401 },
      );
    }

    if (priorFails > 0) {
      await redis.del(failKey);
    }

    const user = await resolveAuthUser(email);
    const response = NextResponse.json({ ok: true, user });
    attachSessionCookie(response, email);
    return response;
  } catch (error) {
    console.error("login-password failed", error);
    return NextResponse.json(
      { ok: false, error: "비밀번호 로그인에 실패했습니다." },
      { status: 500 },
    );
  }
}
