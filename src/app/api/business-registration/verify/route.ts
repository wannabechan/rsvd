import { NextResponse } from "next/server";
import {
  BUSINESS_REGISTRATION_INVALID_MESSAGE,
  BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
  isBusinessRegistrationShapeValid,
  normalizeBusinessRegistration,
} from "@/domain/business-registration";
import {
  checkBusinessRegistrationWithNts,
  signBusinessRegistrationProof,
} from "@/lib/business-registration";
import { getRedis } from "@/lib/redis";
import { requireAdminOrOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

const VERIFY_MAX_PER_HOUR = 30;
const VERIFY_WINDOW_SECONDS = 60 * 60;

/** 국세청 진위확인 for the 사업자등록증 field (owner or admin). */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminOrOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const redis = getRedis();
    const rateKey = `rsvd:business-registration:verify-rate:${auth.email}`;
    const count = await redis.incr(rateKey);
    if (count === 1) {
      await redis.expire(rateKey, VERIFY_WINDOW_SECONDS);
    }
    if (count > VERIFY_MAX_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const value = normalizeBusinessRegistration(body);
    if (!isBusinessRegistrationShapeValid(value)) {
      return NextResponse.json(
        { ok: false, reason: "invalid", error: BUSINESS_REGISTRATION_INVALID_MESSAGE },
        { status: 422 },
      );
    }

    const check = await checkBusinessRegistrationWithNts(value);
    if (!check.ok) {
      return check.reason === "invalid"
        ? NextResponse.json(
            {
              ok: false,
              reason: "invalid",
              error: BUSINESS_REGISTRATION_INVALID_MESSAGE,
            },
            { status: 422 },
          )
        : NextResponse.json(
            {
              ok: false,
              reason: "unavailable",
              error: BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
            },
            { status: 503 },
          );
    }

    return NextResponse.json(
      { ok: true, proof: signBusinessRegistrationProof(auth.email, value) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("business-registration verify failed", error);
    return NextResponse.json(
      {
        ok: false,
        reason: "unavailable",
        error: BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
      },
      { status: 500 },
    );
  }
}
