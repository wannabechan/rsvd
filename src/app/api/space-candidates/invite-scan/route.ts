import { NextResponse } from "next/server";
import { pinCandidateInviteScan } from "@/lib/candidate-invite-token";
import {
  consumeRedisWindowQuota,
  requestClientIp,
} from "@/lib/request-rate-limit";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * Owner scanned the QR (logged in or not): accept a live token and pin it so
 * login / sign-up can outlast the 2-minute QR.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const allowed = await consumeRedisWindowQuota({
      key: `rsvd:candidate-invite:scan-ip:${requestClientIp(request)}`,
      max: 30,
      windowSec: 10 * 60,
      failOpen: process.env.NODE_ENV !== "production",
    });
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }

    const body = (await request.json()) as { token?: unknown };
    const token = typeof body.token === "string" ? body.token : "";
    const record = await pinCandidateInviteScan(token);
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "만료되었거나 유효하지 않은 QR 코드입니다." },
        { status: 410, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("space candidates invite-scan POST failed", error);
    return NextResponse.json(
      { ok: false, error: "QR 코드를 확인하지 못했습니다." },
      { status: 500 },
    );
  }
}
