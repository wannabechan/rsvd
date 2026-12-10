import { NextResponse } from "next/server";
import {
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
    const authUrl = getGmailAuthUrl(redirectUri);
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error("gmail oauth start failed", error);
    return NextResponse.json({ error: "OAuth start failed" }, { status: 500 });
  }
}
