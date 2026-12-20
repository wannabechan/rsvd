import { NextResponse } from "next/server";
import { isOwnerDemotionDeactivated } from "@/domain/admin-space";
import { normalizeEmail } from "@/domain/auth";
import {
  isGuestMemoSelfTarget,
  normalizeGuestMemoText,
} from "@/domain/guest-memo";
import { loyaltyIndexDisplayForRecord } from "@/domain/loyalty-index";
import { listCatalogSpaces } from "@/lib/admin-catalog";
import {
  createGuestMemo,
  ensureCatchtableCancelMemoBackfilled,
  ensureCatchtableStoreDateMemoBackfilled,
  listGuestMemosForSpaces,
  softDeleteGuestMemo,
  updateGuestMemo,
} from "@/lib/guest-memo-store";
import { isRedisConfigured } from "@/lib/redis";
import {
  getReservationRequest,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";
import { listActiveStoreStaffSpaceIds } from "@/lib/store-staff";

type GuestMemoScope = {
  visibleSpaceIds: string[];
  spaceNameById: Map<string, string>;
};

/**
 * Resolve memo visibility scope for `(spaceId, userEmail)`:
 * - Owner / Admin: all spaces owned by `targetSpace.adminEmail`.
 * - Active staff / supervisor: all spaces owned by `targetSpace.adminEmail`
 *   where the user holds active staff/supervisor permission (must include `spaceId`).
 */
async function resolveGuestMemoScope(
  spaceId: string,
  userEmail: string,
  isAdmin: boolean,
): Promise<GuestMemoScope | null> {
  const sid = spaceId.trim();
  if (!sid) {
    return null;
  }
  const spaces = await listCatalogSpaces();
  const targetSpace = spaces.find((row) => row.id === sid);
  if (!targetSpace) {
    return null;
  }
  const ownerEmail = normalizeEmail(targetSpace.adminEmail);
  const ownerSpaces = ownerEmail
    ? spaces.filter(
        (row) =>
          normalizeEmail(row.adminEmail) === ownerEmail &&
          (!isOwnerDemotionDeactivated(row) || row.id === targetSpace.id),
      )
    : [targetSpace];
  const normalizedUser = normalizeEmail(userEmail);

  let visibleSpaces = ownerSpaces;
  if (!isAdmin && (!ownerEmail || ownerEmail !== normalizedUser)) {
    const staffSpaceIds = new Set(
      await listActiveStoreStaffSpaceIds(normalizedUser),
    );
    if (!staffSpaceIds.has(targetSpace.id)) {
      return null;
    }
    visibleSpaces = ownerSpaces.filter((row) => staffSpaceIds.has(row.id));
  }

  const spaceNameById = new Map<string, string>();
  const visibleSpaceIds: string[] = [];
  for (const row of visibleSpaces) {
    visibleSpaceIds.push(row.id);
    spaceNameById.set(row.id, row.name.trim() || "매장");
  }
  return { visibleSpaceIds, spaceNameById };
}

function forbidSelfGuestMemo(viewerEmail: string, guestEmail: string) {
  if (!isGuestMemoSelfTarget(viewerEmail, guestEmail)) {
    return null;
  }
  return NextResponse.json(
    { ok: false, error: "권한이 없습니다." },
    { status: 403 },
  );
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
    const selfBlocked = forbidSelfGuestMemo(auth.email, guestEmail);
    if (selfBlocked) {
      return selfBlocked;
    }
    const scope = await resolveGuestMemoScope(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!scope) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    await ensureCatchtableCancelMemoBackfilled();
    await ensureCatchtableStoreDateMemoBackfilled();
    const memos = await listGuestMemosForSpaces(
      scope.visibleSpaceIds,
      guestEmail,
      scope.spaceNameById,
    );
    const loyaltyRecord = isReservationRequestStoreConfigured()
      ? await getReservationRequest(spaceId, guestEmail)
      : null;
    const loyaltyIndexDisplay = loyaltyIndexDisplayForRecord(loyaltyRecord);
    return NextResponse.json({ ok: true, memos, loyaltyIndexDisplay });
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
    const selfBlocked = forbidSelfGuestMemo(auth.email, guestEmail);
    if (selfBlocked) {
      return selfBlocked;
    }
    const scope = await resolveGuestMemoScope(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!scope) {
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
    const memos = await listGuestMemosForSpaces(
      scope.visibleSpaceIds,
      guestEmail,
      scope.spaceNameById,
    );
    return NextResponse.json({
      ok: true,
      memo: {
        ...created.memo,
        spaceName: scope.spaceNameById.get(spaceId) ?? "매장",
      },
      memos,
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
      memoSpaceId?: unknown;
      guestEmail?: unknown;
      memoId?: unknown;
      text?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const memoSpaceId =
      typeof body.memoSpaceId === "string" && body.memoSpaceId.trim()
        ? body.memoSpaceId.trim()
        : spaceId;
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
    const selfBlocked = forbidSelfGuestMemo(auth.email, guestEmail);
    if (selfBlocked) {
      return selfBlocked;
    }
    const scope = await resolveGuestMemoScope(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!scope || !scope.visibleSpaceIds.includes(memoSpaceId)) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const updated = await updateGuestMemo({
      spaceId: memoSpaceId,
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
    const memos = await listGuestMemosForSpaces(
      scope.visibleSpaceIds,
      guestEmail,
      scope.spaceNameById,
    );
    return NextResponse.json({
      ok: true,
      memo: {
        ...updated.memo,
        spaceName: scope.spaceNameById.get(memoSpaceId) ?? "매장",
      },
      memos,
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
      memoSpaceId?: unknown;
      guestEmail?: unknown;
      memoId?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const memoSpaceId =
      typeof body.memoSpaceId === "string" && body.memoSpaceId.trim()
        ? body.memoSpaceId.trim()
        : spaceId;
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
    const selfBlocked = forbidSelfGuestMemo(auth.email, guestEmail);
    if (selfBlocked) {
      return selfBlocked;
    }
    const scope = await resolveGuestMemoScope(
      spaceId,
      auth.email,
      auth.user.role === "admin",
    );
    if (!scope || !scope.visibleSpaceIds.includes(memoSpaceId)) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    const deleted = await softDeleteGuestMemo({
      spaceId: memoSpaceId,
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
    const memos = await listGuestMemosForSpaces(
      scope.visibleSpaceIds,
      guestEmail,
      scope.spaceNameById,
    );
    return NextResponse.json({
      ok: true,
      memo: {
        ...deleted.memo,
        spaceName: scope.spaceNameById.get(memoSpaceId) ?? "매장",
      },
      memos,
    });
  } catch (error) {
    console.error("guest-memos DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "메모를 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}
