import { NextResponse } from "next/server";
import { resolveAuthUser } from "@/lib/auth-user";
import {
  clearSessionCookie,
  readSessionEmail,
} from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** Current signed session → AuthUser (or 401). */
export async function GET() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const session = await readSessionEmail();
    if (!session.ok) {
      const response = NextResponse.json(
        { ok: false, error: session.error },
        { status: 401 },
      );
      clearSessionCookie(response);
      return response;
    }
    const user = await resolveAuthUser(session.email);
    return NextResponse.json(
      { ok: true, user },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("auth session GET failed", error);
    return NextResponse.json(
      { ok: false, error: "세션 확인에 실패했습니다." },
      { status: 500 },
    );
  }
}

/** Clear HttpOnly session cookie. */
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
