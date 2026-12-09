import { NextResponse } from "next/server";
import { normalizePushSubscriptionInput } from "@/domain/web-push";
import { requireSessionUser } from "@/lib/session";
import { isRedisConfigured } from "@/lib/redis";
import {
  getVapidPublicKey,
  isWebPushConfigured,
} from "@/lib/web-push-sender";
import {
  listPushSubscriptionsForUser,
  removePushSubscriptionForUser,
  upsertPushSubscriptionForUser,
} from "@/lib/web-push-store";

export async function GET() {
  try {
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    const configured = isWebPushConfigured() && isRedisConfigured();
    const publicKey = configured ? getVapidPublicKey() : null;
    const subs = configured
      ? await listPushSubscriptionsForUser(auth.email)
      : [];
    return NextResponse.json({
      ok: true,
      configured,
      publicKey,
      subscriptionCount: subs.length,
    });
  } catch (error) {
    console.error("push subscription GET failed", error);
    return NextResponse.json(
      { ok: false, error: "알림 설정을 확인하지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!isWebPushConfigured() || !isRedisConfigured()) {
      return NextResponse.json(
        { ok: false, error: "푸시 알림이 설정되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    const body = (await request.json()) as { subscription?: unknown };
    const parsed = normalizePushSubscriptionInput(body.subscription);
    if (!parsed) {
      return NextResponse.json(
        { ok: false, error: "유효하지 않은 푸시 구독 정보입니다." },
        { status: 400 },
      );
    }
    const next = await upsertPushSubscriptionForUser(auth.email, parsed);
    return NextResponse.json({
      ok: true,
      subscriptionCount: next.length,
    });
  } catch (error) {
    console.error("push subscription POST failed", error);
    return NextResponse.json(
      { ok: false, error: "알림 구독을 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!isRedisConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    const body = (await request.json()) as { endpoint?: unknown };
    const endpoint =
      typeof body.endpoint === "string" ? body.endpoint.trim() : "";
    if (!endpoint) {
      return NextResponse.json(
        { ok: false, error: "구독 엔드포인트가 필요합니다." },
        { status: 400 },
      );
    }
    const next = await removePushSubscriptionForUser(auth.email, endpoint);
    return NextResponse.json({
      ok: true,
      subscriptionCount: next.length,
    });
  } catch (error) {
    console.error("push subscription DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "알림 구독을 해제하지 못했습니다." },
      { status: 500 },
    );
  }
}
