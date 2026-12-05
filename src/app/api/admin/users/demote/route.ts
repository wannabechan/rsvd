import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { demoteOwnerUser } from "@/lib/owner-demotion";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as {
      email?: unknown;
      grade?: unknown;
      confirmEmail?: unknown;
    };
    const email = normalizeEmail(
      typeof body.email === "string" ? body.email : "",
    );
    const confirmEmail = normalizeEmail(
      typeof body.confirmEmail === "string" ? body.confirmEmail : "",
    );
    const grade = typeof body.grade === "string" ? body.grade.trim() : "";

    const result = await demoteOwnerUser({ email, grade, confirmEmail });
    if (!result.ok) {
      const status =
        result.reason === "email-mismatch" || result.reason === "invalid-grade"
          ? 400
          : result.reason === "blocked"
            ? 409
            : result.reason === "not-owner"
              ? 404
              : 503;
      return NextResponse.json(
        { ok: false, reason: result.reason, error: result.error },
        { status },
      );
    }

    revalidatePath(routes.adminUsers);
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceCandidates);
    revalidatePath(routes.spaceList);

    return NextResponse.json({
      ok: true,
      email: result.userEmail,
      grade: result.grade,
    });
  } catch (error) {
    console.error("admin users demote POST failed", error);
    return NextResponse.json(
      { ok: false, error: "등급 수정에 실패했습니다." },
      { status: 500 },
    );
  }
}
