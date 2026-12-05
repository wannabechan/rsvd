/**
 * Shared auth for Vercel cron routes. Fail closed when CRON_SECRET is unset.
 */

import { NextResponse } from "next/server";
import { timingSafeStringEqual } from "@/lib/otp-core";

/** Returns a 401 response when unauthorized; null when the caller may proceed. */
export function unauthorizedCronResponse(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "cron secret is not configured" },
      { status: 401 },
    );
  }
  const header = request.headers.get("authorization") ?? "";
  if (!timingSafeStringEqual(header, `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return null;
}
