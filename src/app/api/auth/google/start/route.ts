import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  GMAIL_OAUTH_STATE_COOKIE,
  getAppOrigin,
  getGmailAuthUrl,
  isGmailOauthSetupAllowed,
} from "@/lib/gmail-oauth";
import { requireAdminSession } from "@/lib/session";

export async function GET(request: Request) {
  if (!isGmailOauthSetupAllowed()) {
    return NextResponse.json(
      { error: "Gmail OAuth setup is disabled. Set ALLOW_GMAIL_OAUTH_SETUP=true temporarily." },
      { status: 403 },
    );
  }

  const auth = await requireAdminSession();
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const origin = getAppOrigin(request);
    const redirectUri = `${origin}/api/auth/google/callback`;
    const state = randomBytes(16).toString("hex");
    const authUrl = getGmailAuthUrl(redirectUri, state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set(GMAIL_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    console.error("gmail oauth start failed", error);
    return NextResponse.json({ error: "OAuth start failed" }, { status: 500 });
  }
}
