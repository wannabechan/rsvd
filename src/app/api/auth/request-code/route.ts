import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/domain/auth";
import { sendLoginCodeEmail } from "@/lib/gmail-send";
import {
  createOtpCookieValue,
  generateLoginCode,
  OTP_COOKIE,
  otpCookieOptions,
} from "@/lib/otp";
import { isRedisConfigured } from "@/lib/redis";
import {
  consumeRedisWindowQuota,
  requestClientIp,
} from "@/lib/request-rate-limit";

const OTP_REQUEST_MAX = 10;
const OTP_REQUEST_IP_MAX = 30;
const OTP_REQUEST_WINDOW_SECONDS = 10 * 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string };
    const email = normalizeEmail(body.email ?? "");

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "올바른 이메일을 입력해 주세요." },
        { status: 400 },
      );
    }

    if (!isRedisConfigured() && process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { ok: false, error: "로그인 코드 발송에 실패했습니다. 잠시 후 다시 시도해 주세요." },
        { status: 503 },
      );
    }

    const failOpen = process.env.NODE_ENV !== "production" && !isRedisConfigured();
    const [emailAllowed, ipAllowed] = await Promise.all([
      consumeRedisWindowQuota({
        key: `rsvd:otp-req:email:${email}`,
        max: OTP_REQUEST_MAX,
        windowSec: OTP_REQUEST_WINDOW_SECONDS,
        failOpen,
      }),
      consumeRedisWindowQuota({
        key: `rsvd:otp-req:ip:${requestClientIp(request)}`,
        max: OTP_REQUEST_IP_MAX,
        windowSec: OTP_REQUEST_WINDOW_SECONDS,
        failOpen,
      }),
    ]);
    if (!emailAllowed || !ipAllowed) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const code = generateLoginCode();
    await sendLoginCodeEmail(email, code);

    const response = NextResponse.json({ ok: true });
    response.cookies.set(OTP_COOKIE, createOtpCookieValue(email, code), otpCookieOptions());
    return response;
  } catch (error) {
    console.error("request-code failed", error);
    return NextResponse.json(
      { ok: false, error: "로그인 코드 발송에 실패했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
}
