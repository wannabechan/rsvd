import { NextResponse } from "next/server";
import {
  enrichStaffDeskList,
  listStoreStaffForStaffEmail,
} from "@/lib/store-staff";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** GET — pending/active memberships for the signed-in staff account. */
export async function GET() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    const rows = await listStoreStaffForStaffEmail(auth.email);
    const memberships = await enrichStaffDeskList(rows);
    return NextResponse.json({ ok: true, memberships });
  } catch (error) {
    console.error("staff memberships GET failed", error);
    return NextResponse.json(
      { ok: false, error: "불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
