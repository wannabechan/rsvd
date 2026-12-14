import { NextResponse } from "next/server";
import { filterAdminReservationUsers } from "@/domain/admin-reservation-register";
import { normalizeEmail } from "@/domain/auth";
import { listCatalogUsers } from "@/lib/admin-catalog";
import { requireStoreOperatorSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** GET ?q= — platform-wide live search for 관리자 예약 등록 (nickname/phone/email). */
export async function GET(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireStoreOperatorSession();
    if (!auth.ok) {
      return auth.response;
    }

    const q = new URL(request.url).searchParams.get("q") ?? "";
    const actor = normalizeEmail(auth.email);
    const users = await listCatalogUsers();
    const filtered = filterAdminReservationUsers(users, q)
      .filter((row) => {
        const email = normalizeEmail(row.email);
        if (!email || email === actor) {
          return false;
        }
        // Hide sample / platform admin grade noise from operator picker.
        if (row.grade === "sample" || row.grade === "admin") {
          return false;
        }
        return true;
      })
      .slice(0, 30)
      .map((row) => ({
        email: normalizeEmail(row.email),
        nickname: row.nickname,
        phone: row.phone,
        grade: row.grade,
      }));

    return NextResponse.json(
      { ok: true, users: filtered },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("owner admin-reservations users GET failed", error);
    return NextResponse.json(
      { ok: false, error: "사용자 검색에 실패했습니다." },
      { status: 500 },
    );
  }
}
