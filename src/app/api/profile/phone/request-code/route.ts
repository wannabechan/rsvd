import { NextResponse } from "next/server";
import {
  isValidPhone,
  normalizePhone,
  PHONE_ALREADY_REGISTERED_MESSAGE,
} from "@/domain/auth";
import {
  createPhoneOtpCookieValue,
  generatePhoneCode,
  PHONE_OTP_COOKIE,
  phoneOtpCookieOptions,
} from "@/lib/phone-otp";
import { isRedisConfigured } from "@/lib/redis";
import { consumeRedisWindowQuota } from "@/lib/request-rate-limit";
import { requireSessionUser } from "@/lib/session";
import { isSmsConfigured, sendPhoneVerificationCode } from "@/lib/sms-send";
import {
  isPhoneHeldByOtherAccount,
  isUserStoreConfigured,
} from "@/lib/user-store";

const PHONE_OTP_REQUEST_MAX = 10;
const PHONE_OTP_USER_REQUEST_MAX = 15;
const PHONE_OTP_REQUEST_WINDOW_SECONDS = 10 * 60;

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

    const body = (await request.json()) as { phone?: string };
    const phone = normalizePhone(body.phone ?? "");

    if (!isValidPhone(phone)) {
      return NextResponse.json(
        { ok: false, error: "올바른 휴대폰 번호를 입력해 주세요." },
        { status: 400 },
      );
    }

    if (await isPhoneHeldByOtherAccount(phone, auth.email)) {
      return NextResponse.json(
        { ok: false, error: PHONE_ALREADY_REGISTERED_MESSAGE },
        { status: 409 },
      );
    }

    if (!isRedisConfigured() && process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { ok: false, error: "프로필 저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const failOpen = process.env.NODE_ENV !== "production" && !isRedisConfigured();
    const [phoneAllowed, userAllowed] = await Promise.all([
      consumeRedisWindowQuota({
        key: `rsvd:otp-req:phone:${phone}`,
        max: PHONE_OTP_REQUEST_MAX,
        windowSec: PHONE_OTP_REQUEST_WINDOW_SECONDS,
        failOpen,
      }),
      consumeRedisWindowQuota({
        key: `rsvd:otp-req:phone-user:${auth.email}`,
        max: PHONE_OTP_USER_REQUEST_MAX,
        windowSec: PHONE_OTP_REQUEST_WINDOW_SECONDS,
        failOpen,
      }),
    ]);
    if (!phoneAllowed || !userAllowed) {
      return NextResponse.json(
        { ok: false, error: "인증 문자 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const code = generatePhoneCode();
    await sendPhoneVerificationCode(phone, code);

    // Dev-only fallback when SMS is not wired; never expose codes in production.
    const payload: { ok: true; debugCode?: string } = { ok: true };
    if (!isSmsConfigured() && process.env.NODE_ENV !== "production") {
      payload.debugCode = code;
    }

    const response = NextResponse.json(payload);
    response.cookies.set(
      PHONE_OTP_COOKIE,
      createPhoneOtpCookieValue(auth.email, phone, code),
      phoneOtpCookieOptions(),
    );
    return response;
  } catch (error) {
    console.error("phone request-code failed", error);
    return NextResponse.json(
      {
        ok: false,
        error: "인증 코드 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 },
    );
  }
}
