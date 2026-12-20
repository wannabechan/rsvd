import { google } from "googleapis";

const SCOPES = ["https://www.googleapis.com/auth/gmail.send"];

export { getAppOrigin } from "@/lib/app-origin";

export function getGmailOAuthClient(redirectUri: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET");
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export const GMAIL_OAUTH_STATE_COOKIE = "rsvd_gmail_oauth_state";

export function getGmailAuthUrl(redirectUri: string, state: string) {
  const client = getGmailOAuthClient(redirectUri);
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
  });
}

export function isGmailOauthSetupAllowed() {
  return process.env.ALLOW_GMAIL_OAUTH_SETUP === "true";
}
