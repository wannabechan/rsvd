import { NextResponse } from "next/server";
import {
  enrichOwnerStaffList,
  inviteStoreStaff,
  listStoreStaffForSpace,
} from "@/lib/store-staff";
import { getOwnedCatalogSpaceById } from "@/lib/admin-catalog";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** GET ?spaceId= — staff list for one owned store. */
export async function GET(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    const spaceId = new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장이 필요합니다." },
        { status: 400 },
      );
    }
    const space = await getOwnedCatalogSpaceById(auth.email, spaceId);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    const rows = await listStoreStaffForSpace(space.id);
    const staff = await enrichOwnerStaffList(rows);
    return NextResponse.json({ ok: true, staff });
  } catch (error) {
    console.error("owner staff GET failed", error);
    return NextResponse.json({ ok: false, error: "불러오지 못했습니다." }, { status: 500 });
  }
}

/** POST — invite staff by exact email. */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    const body = (await request.json()) as {
      spaceId?: string;
      staffEmail?: string;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const staffEmail =
      typeof body.staffEmail === "string" ? body.staffEmail.trim() : "";
    if (!spaceId || !staffEmail) {
      return NextResponse.json(
        { ok: false, error: "매장과 이메일이 필요합니다." },
        { status: 400 },
      );
    }
    const space = await getOwnedCatalogSpaceById(auth.email, spaceId);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    const result = await inviteStoreStaff({
      spaceId: space.id,
      spaceName: space.name,
      ownerEmail: auth.email,
      staffEmail,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 400 },
      );
    }
    const [item] = await enrichOwnerStaffList([result.membership]);
    return NextResponse.json({ ok: true, membership: item });
  } catch (error) {
    console.error("owner staff POST failed", error);
    return NextResponse.json({ ok: false, error: "초대에 실패했습니다." }, { status: 500 });
  }
}
