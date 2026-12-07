import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/domain/auth";
import {
  BUSINESS_REGISTRATION_INVALID_MESSAGE,
  BUSINESS_REGISTRATION_IN_USE_MESSAGE,
  BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
  isBusinessRegistrationShapeValid,
  normalizeBusinessRegistration,
} from "@/domain/business-registration";
import { resolveUserRole } from "@/lib/admin";
import { isBusinessRegistrationHeldByOtherAccount } from "@/lib/admin-catalog";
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
    // Target store account for the duplicate check: the store's adminEmail.
    // Admins may verify on behalf of an owner; owners always verify for
    // themselves, so a client-supplied adminEmail cannot claim someone else's
    // account. Falls back to the caller.
    const requestedTarget =
      typeof body.adminEmail === "string" ? normalizeEmail(body.adminEmail) : "";
    const targetEmail =
      resolveUserRole(auth.email) === "admin" &&
      requestedTarget &&
      isValidEmail(requestedTarget)
        ? requestedTarget
        : auth.email;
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

    // Same number reused by the target account's own stores is fine;
    // a number already held by a different account is called out separately.
    if (
      await isBusinessRegistrationHeldByOtherAccount(
        value.registrationNumber,
        targetEmail,
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          reason: "in-use",
          error: BUSINESS_REGISTRATION_IN_USE_MESSAGE,
        },
        { status: 422 },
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
