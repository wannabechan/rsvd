import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/domain/auth";
import { resolveUserRole } from "@/lib/admin";
import {
  ensureAccountEmailMigration,
  getSessionRevokedBeforeMs,
} from "@/lib/account-email-migration";
import { getAuthSecret } from "@/lib/auth-secret";
import { buildAuthUser } from "@/lib/user-store";

/** HttpOnly signed session cookie (web + future WebView). */
export const SESSION_COOKIE = "rsvd_session";

/** 30 days — long enough for web 1차, short enough to rotate. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type SessionPayload = {
  email: string;
  exp: number;
};

export function createSessionCookieValue(email: string): string {
  const payload: SessionPayload = {
    email: normalizeEmail(email),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", getAuthSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionCookieValue(
  cookieValue: string | undefined,
):
  | { ok: true; email: string; issuedAt: number }
  | { ok: false; error: string } {
  if (!cookieValue) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "세션이 올바르지 않습니다." };
  }
  const [body, sig] = parts;

  const expectedSig = createHmac("sha256", getAuthSecret())
    .update(body)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { ok: false, error: "세션이 올바르지 않습니다." };
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as SessionPayload;
  } catch {
    return { ok: false, error: "세션이 올바르지 않습니다." };
  }

  if (payload.exp < Date.now()) {
    return { ok: false, error: "세션이 만료되었습니다. 다시 로그인해 주세요." };
  }

  const email = normalizeEmail(payload.email ?? "");
  if (!isValidEmail(email)) {
    return { ok: false, error: "세션이 올바르지 않습니다." };
  }

  return { ok: true, email, issuedAt: payload.exp - SESSION_TTL_MS };
}

export function sessionCookieOptions(
  maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000),
) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function attachSessionCookie(
  response: NextResponse,
  email: string,
): NextResponse {
  response.cookies.set(
    SESSION_COOKIE,
    createSessionCookieValue(email),
    sessionCookieOptions(),
  );
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE, "", {
    ...sessionCookieOptions(0),
    maxAge: 0,
  });
  return response;
}

/** Read + verify session from the request cookie jar. */
export async function readSessionEmail(): Promise<
  { ok: true; email: string } | { ok: false; error: string }
> {
  const jar = await cookies();
  await ensureAccountEmailMigration();
  const verified = verifySessionCookieValue(jar.get(SESSION_COOKIE)?.value);
  if (!verified.ok) {
    return verified;
  }
  const revokedBefore = await getSessionRevokedBeforeMs(verified.email);
  if (revokedBefore !== null && verified.issuedAt < revokedBefore) {
    return {
      ok: false,
      error: "세션이 만료되었습니다. 다시 로그인해 주세요.",
    };
  }
  return { ok: true, email: verified.email };
}

export async function requireSessionUser(): Promise<
  | { ok: true; email: string; user: Awaited<ReturnType<typeof buildAuthUser>> }
  | { ok: false; response: NextResponse }
> {
  const session = await readSessionEmail();
  if (!session.ok) {
    const response = NextResponse.json(
      { ok: false, error: session.error },
      { status: 401 },
    );
    clearSessionCookie(response);
    return { ok: false, response };
  }
  const user = await buildAuthUser(session.email);
  return { ok: true, email: session.email, user };
}

export async function requireAdminSession(): Promise<
  | { ok: true; email: string; user: Awaited<ReturnType<typeof buildAuthUser>> }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireSessionUser();
  if (!auth.ok) {
    return auth;
  }
  if (resolveUserRole(auth.email) !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "관리자 권한이 필요합니다." },
        { status: 403 },
      ),
    };
  }
  return auth;
}

export async function requireOwnerSession(): Promise<
  | { ok: true; email: string; user: Awaited<ReturnType<typeof buildAuthUser>> }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireSessionUser();
  if (!auth.ok) {
    return auth;
  }
  if (!auth.user.ownerVerified) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "사장님 인증이 필요합니다." },
        { status: 403 },
      ),
    };
  }
  return auth;
}

/** Verified owner or active supervisor (책임자) for store-side reservation chat. */
export async function requireStoreOperatorSession(): Promise<
  | { ok: true; email: string; user: Awaited<ReturnType<typeof buildAuthUser>> }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireSessionUser();
  if (!auth.ok) {
    return auth;
  }
  if (!auth.user.ownerVerified && !auth.user.hasActiveSupervisorDesk) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "사장님 또는 책임자 권한이 필요합니다." },
        { status: 403 },
      ),
    };
  }
  return auth;
}

/** Admin console or verified owner (e.g. shared image upload). */
export async function requireAdminOrOwnerSession(): Promise<
  | { ok: true; email: string; user: Awaited<ReturnType<typeof buildAuthUser>> }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireSessionUser();
  if (!auth.ok) {
    return auth;
  }
  const isAdmin = resolveUserRole(auth.email) === "admin";
  if (!isAdmin && !auth.user.ownerVerified) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "권한이 필요합니다." },
        { status: 403 },
      ),
    };
  }
  return auth;
}
