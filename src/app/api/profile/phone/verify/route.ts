import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isValidLoginCode,
  isValidPhone,
  normalizePhone,
  PHONE_ALREADY_REGISTERED_MESSAGE,
} from "@/domain/auth";
import {
  PHONE_OTP_COOKIE,
  phoneOtpCookieOptions,
  verifyPhoneOtpCookieValue,
} from "@/lib/phone-otp";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  isPhoneHeldByOtherAccount,
  isUserStoreConfigured,
  updatePhone,
} from "@/lib/user-store";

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

    const body = (await request.json()) as {
      phone?: string;
      code?: string;
    };
    const phone = normalizePhone(body.phone ?? "");
    const code = (body.code ?? "").trim();

    if (!isValidPhone(phone)) {
      return NextResponse.json(
        { ok: false, error: "올바른 휴대폰 번호를 입력해 주세요." },
        { status: 400 },
      );
    }
    if (!isValidLoginCode(code)) {
      return NextResponse.json(
        { ok: false, error: "인증 코드 6자리를 입력해 주세요." },
        { status: 400 },
      );
    }

    const jar = await cookies();
    const verified = await verifyPhoneOtpCookieValue(
      jar.get(PHONE_OTP_COOKIE)?.value,
      auth.email,
      phone,
      code,
    );
    if (!verified.ok) {
      const response = NextResponse.json(
        { ok: false, error: verified.error },
        { status: 400 },
      );
      if (verified.clearCookie) {
        response.cookies.set(PHONE_OTP_COOKIE, "", {
          ...phoneOtpCookieOptions(0),
          maxAge: 0,
        });
      } else if (verified.nextCookie) {
        response.cookies.set(
          PHONE_OTP_COOKIE,
          verified.nextCookie,
          phoneOtpCookieOptions(),
        );
      }
      return response;
    }

    // Race guard: another account may have claimed the number after SMS send.
    if (await isPhoneHeldByOtherAccount(phone, auth.email)) {
      return NextResponse.json(
        { ok: false, error: PHONE_ALREADY_REGISTERED_MESSAGE },
        { status: 409 },
      );
    }

    await updatePhone(auth.email, phone);
    const user = await buildAuthUser(auth.email);
    const response = NextResponse.json({
      ok: true,
      user,
    });
    response.cookies.set(PHONE_OTP_COOKIE, "", {
      ...phoneOtpCookieOptions(0),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("phone verify failed", error);
    return NextResponse.json(
      { ok: false, error: "연락처 인증에 실패했습니다." },
      { status: 500 },
    );
  }
}
