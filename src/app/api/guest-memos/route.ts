import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { normalizeGuestMemoText } from "@/domain/guest-memo";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import {
  createGuestMemo,
  listGuestMemos,
  softDeleteGuestMemo,
  updateGuestMemo,
} from "@/lib/guest-memo-store";
import { isRedisConfigured } from "@/lib/redis";
import { requireSessionUser } from "@/lib/session";
import { listActiveStoreStaffSpaceIds } from "@/lib/store-staff";

async function authorizeSpaceOperator(
  spaceId: string,
  userEmail: string,
  isAdmin: boolean,
): Promise<boolean> {
  if (isAdmin) {
    return true;
  }
  const space = await getCatalogSpaceById(spaceId);
  if (!space) {
    return false;
  }
  const normalizedUser = normalizeEmail(userEmail);
  if (normalizeEmail(space.adminEmail) === normalizedUser) {
    return true;
  }
  const staffSpaceIds = await listActiveStoreStaffSpaceIds(normalizedUser);
  return staffSpaceIds.includes(space.id);
}

export async function GET(request: Request) {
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
    const { searchParams } = new URL(request.url);
    const spaceId = searchParams.get("spaceId")?.trim() ?? "";
    const guestEmail = normalizeEmail(searchParams.get("guestEmail") ?? "");
    if (!spaceId || !guestEmail) {
      return NextResponse.json(
        { ok: false, error: "매장과 손님 정보가 필요합니다." },
        { status: 400 },
      );
    }
    const allowed = await authorizeSpaceOperator(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const memos = await listGuestMemos(spaceId, guestEmail);
    return NextResponse.json({ ok: true, memos });
  } catch (error) {
    console.error("guest-memos GET failed", error);
    return NextResponse.json(
      { ok: false, error: "메모를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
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
    const body = (await request.json()) as {
      spaceId?: unknown;
      guestEmail?: unknown;
      text?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const text = normalizeGuestMemoText(body.text);
    if (!spaceId || !guestEmail || !text) {
      return NextResponse.json(
        { ok: false, error: "메모 내용을 입력해 주세요." },
        { status: 400 },
      );
    }
    const allowed = await authorizeSpaceOperator(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const created = await createGuestMemo({
      spaceId,
      guestEmail,
      authorEmail: auth.email,
      authorNickname: auth.user.nickname || auth.email.split("@")[0] || "운영자",
      text,
    });
    if (!created) {
      return NextResponse.json(
        { ok: false, error: "메모를 저장하지 못했습니다." },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      memo: created.memo,
      memos: created.memos,
    });
  } catch (error) {
    console.error("guest-memos POST failed", error);
    return NextResponse.json(
      { ok: false, error: "메모를 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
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
    const body = (await request.json()) as {
      spaceId?: unknown;
      guestEmail?: unknown;
      memoId?: unknown;
      text?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const memoId = typeof body.memoId === "string" ? body.memoId.trim() : "";
    const text = normalizeGuestMemoText(body.text);
    if (!spaceId || !guestEmail || !memoId || !text) {
      return NextResponse.json(
        { ok: false, error: "수정할 메모 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }
    const allowed = await authorizeSpaceOperator(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const updated = await updateGuestMemo({
      spaceId,
      guestEmail,
      memoId,
      authorEmail: auth.email,
      text,
    });
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "본인이 작성한 메모만 수정할 수 있습니다." },
        { status: 403 },
      );
    }
    return NextResponse.json({
      ok: true,
      memo: updated.memo,
      memos: updated.memos,
    });
  } catch (error) {
    console.error("guest-memos PATCH failed", error);
    return NextResponse.json(
      { ok: false, error: "메모를 수정하지 못했습니다." },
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
    const body = (await request.json()) as {
      spaceId?: unknown;
      guestEmail?: unknown;
      memoId?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const memoId = typeof body.memoId === "string" ? body.memoId.trim() : "";
    if (!spaceId || !guestEmail || !memoId) {
      return NextResponse.json(
        { ok: false, error: "삭제할 메모 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }
    const allowed = await authorizeSpaceOperator(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const deleted = await softDeleteGuestMemo({
      spaceId,
      guestEmail,
      memoId,
      authorEmail: auth.email,
    });
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: "본인이 작성한 메모만 삭제할 수 있습니다." },
        { status: 403 },
      );
    }
    return NextResponse.json({
      ok: true,
      memo: deleted.memo,
      memos: deleted.memos,
    });
  } catch (error) {
    console.error("guest-memos DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "메모를 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}
