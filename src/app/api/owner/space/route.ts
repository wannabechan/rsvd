import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/domain/auth";
import {
  getCatalogSpaceByAdminEmail,
  getCatalogSpaceById,
  updateCatalogSpace,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import {
  buildAuthUser,
  isUserStoreConfigured,
} from "@/lib/user-store";

function incompleteErrorMessage(error: unknown): string | null {
  if (!(error instanceof Error)) {
    return null;
  }
  if (!error.message.startsWith("incomplete:")) {
    return null;
  }
  return (
    error.message.slice("incomplete:".length) || "필수 항목을 입력해 주세요."
  );
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function asNoticeText(value: unknown): string {
  if (typeof value === "string") {
    return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .join("\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }
  return "";
}

function asNonNegInt(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return fallback;
  }
  return Math.floor(n);
}

async function requireOwnerUser(emailRaw: string) {
  const email = normalizeEmail(emailRaw);
  if (!isValidEmail(email)) {
    return {
      error: NextResponse.json(
        { ok: false, error: "올바른 이메일을 입력해 주세요." },
        { status: 400 },
      ),
    };
  }
  const user = await buildAuthUser(email);
  if (!user.ownerVerified) {
    return {
      error: NextResponse.json(
        { ok: false, error: "사장님 인증이 필요합니다." },
        { status: 403 },
      ),
    };
  }
  return { email, user };
}

export async function GET(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const emailParam =
      new URL(request.url).searchParams.get("e") ??
      new URL(request.url).searchParams.get("email") ??
      "";
    const auth = await requireOwnerUser(emailParam);
    if ("error" in auth) {
      return auth.error;
    }

    const space = await getCatalogSpaceByAdminEmail(auth.email);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("owner space GET failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 정보를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const body = (await request.json()) as Partial<AdminSpaceEditableFields> & {
      email?: string;
      id?: string;
    };
    const auth = await requireOwnerUser(body.email ?? "");
    if ("error" in auth) {
      return auth.error;
    }

    const owned = await getCatalogSpaceByAdminEmail(auth.email);
    if (!owned) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (id && id !== owned.id) {
      return NextResponse.json(
        { ok: false, error: "이 매장을 수정할 권한이 없습니다." },
        { status: 403 },
      );
    }

    const byId = await getCatalogSpaceById(owned.id);
    if (!byId || normalizeEmail(byId.adminEmail) !== auth.email) {
      return NextResponse.json(
        { ok: false, error: "이 매장을 수정할 권한이 없습니다." },
        { status: 403 },
      );
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const heroImage =
      typeof body.heroImage === "string" ? body.heroImage.trim() : "";

    const fields: AdminSpaceEditableFields = {
      name,
      address,
      contact: typeof body.contact === "string" ? body.contact.trim() : "",
      // Owner cannot reassign admin email — keep matched account.
      adminEmail: byId.adminEmail,
      notices: asNoticeText(body.notices),
      heroImage,
      menuImages: asStringArray(body.menuImages),
      otherImages: asStringArray(body.otherImages),
      bookingBufferDays: asNonNegInt(body.bookingBufferDays, 0),
      maxBookingDays: asNonNegInt(body.maxBookingDays, 30),
      minPartySize: Math.max(1, asNonNegInt(body.minPartySize, 1)),
      maxPartySize: Math.max(1, asNonNegInt(body.maxPartySize, 6)),
      active: Boolean(body.active),
    };

    if (fields.minPartySize > fields.maxPartySize) {
      return NextResponse.json(
        { ok: false, error: "최소 인원은 최대 인원보다 클 수 없습니다." },
        { status: 400 },
      );
    }

    try {
      const space = await updateCatalogSpace(owned.id, fields);
      if (!space) {
        return NextResponse.json(
          { ok: false, error: "매장을 찾을 수 없습니다." },
          { status: 404 },
        );
      }

      revalidatePath(routes.owner);
      revalidatePath(routes.ownerEdit);
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.spaceDetail(owned.id));

      return NextResponse.json({ ok: true, space });
    } catch (error) {
      const incomplete = incompleteErrorMessage(error);
      if (incomplete) {
        return NextResponse.json(
          { ok: false, error: incomplete },
          { status: 400 },
        );
      }
      if (error instanceof Error && error.message === "has-reservations") {
        return NextResponse.json(
          {
            ok: false,
            reason: "has-reservations",
            error: "잔여 예약이 남아있습니다.",
          },
          { status: 409 },
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("owner space PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
