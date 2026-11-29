import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  updateCatalogSpace,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

function incompleteErrorMessage(error: unknown): string | null {
  if (!(error instanceof Error)) {
    return null;
  }
  if (!error.message.startsWith("incomplete:")) {
    return null;
  }
  return error.message.slice("incomplete:".length) || "필수 항목을 입력해 주세요.";
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Preserve newlines and blank lines as one text blob. */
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

export async function PUT(request: Request, context: RouteContext) {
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

    const { id } = await context.params;
    if (!id?.trim()) {
      return NextResponse.json(
        { ok: false, error: "공간 ID가 필요합니다." },
        { status: 400 },
      );
    }

    const body = (await request.json()) as Partial<AdminSpaceEditableFields>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const addressDetail =
      typeof body.addressDetail === "string" ? body.addressDetail.trim() : "";
    const heroImage =
      typeof body.heroImage === "string" ? body.heroImage.trim() : "";

    const fields: AdminSpaceEditableFields = {
      name,
      address,
      addressDetail,
      contact: typeof body.contact === "string" ? body.contact.trim() : "",
      adminEmail:
        typeof body.adminEmail === "string" ? body.adminEmail.trim() : "",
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
      const space = await updateCatalogSpace(id, fields);
      if (!space) {
        return NextResponse.json(
          { ok: false, error: "공간을 찾을 수 없습니다." },
          { status: 404 },
        );
      }

      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.spaceDetail(id));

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
    console.error("admin space PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "공간 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
