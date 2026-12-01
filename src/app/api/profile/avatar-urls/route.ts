import { NextResponse } from "next/server";
import {
  isValidEmail,
  normalizeEmail,
  PROFILE_AVATAR_URL_LOOKUP_MAX,
} from "@/domain/auth";
import { requireSessionUser } from "@/lib/session";
import {
  getProfileAvatarPublicUrls,
  isUserStoreConfigured,
} from "@/lib/user-store";

/**
 * Live avatar URLs by email (current profile version).
 * Used by reservation-chat so past threads pick up profile photo changes.
 */
export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const raw = searchParams.getAll("e");
    const emails = [
      ...new Set(
        raw
          .map((value) => normalizeEmail(value))
          .filter((email) => isValidEmail(email)),
      ),
    ].slice(0, PROFILE_AVATAR_URL_LOOKUP_MAX);

    const urls = await getProfileAvatarPublicUrls(emails);

    return NextResponse.json(
      { ok: true, urls },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("profile avatar-urls GET failed", error);
    return NextResponse.json(
      { ok: false, error: "아바타를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
