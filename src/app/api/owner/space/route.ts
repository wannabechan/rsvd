import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { ADMIN_SPACE_DUPLICATE_NAME_MESSAGE } from "@/domain/admin-space";
import { BUSINESS_REGISTRATION_INVALID_MESSAGE } from "@/domain/business-registration";
import {
  getCatalogSpaceByAdminEmail,
  getOwnedCatalogSpaceById,
  hasDuplicateSpaceName,
  isBusinessRegistrationHeldByOtherAccount,
  updateCatalogSpace,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import {
  asNonNegInt,
  asNoticeText,
  asTrimmedStringArray,
  incompleteSpaceErrorMessage,
} from "@/lib/admin-space-request";
import { resolveSpaceBusinessRegistration } from "@/lib/business-registration";
import { syncReservationRequestsForSpaceChange } from "@/lib/reservation-request-store";
import { routes } from "@/lib/routes";
import { requireOwnerSession } from "@/lib/session";
import { isStoredSpaceImageUrl } from "@/lib/space-image-store";
import {
  isUserStoreConfigured,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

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

    const requestedId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    const space = requestedId
      ? await getOwnedCatalogSpaceById(auth.email, requestedId)
      : await getCatalogSpaceByAdminEmail(auth.email);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      { ok: true, space },
      { headers: { "Cache-Control": "no-store" } },
    );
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

    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as Partial<AdminSpaceEditableFields> & {
      id?: string;
      businessRegistration?: unknown;
    };

    const id = typeof body.id === "string" ? body.id.trim() : "";
    const owned = id
      ? await getOwnedCatalogSpaceById(auth.email, id)
      : await getCatalogSpaceByAdminEmail(auth.email);
    if (!owned) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    if (normalizeEmail(owned.adminEmail) !== auth.email) {
      return NextResponse.json(
        { ok: false, error: "이 매장을 수정할 권한이 없습니다." },
        { status: 403 },
      );
    }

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
      // Owner cannot reassign admin email — keep matched account.
      adminEmail: owned.adminEmail,
      notices: asNoticeText(body.notices),
      heroImage,
      // Only our own stored images; "" = follow the owner account's image.
      // Omitted by an older client → keep what is stored.
      profileImage:
        typeof body.profileImage === "string"
          ? isStoredSpaceImageUrl(body.profileImage)
            ? body.profileImage.trim()
            : ""
          : (owned.profileImage ?? ""),
      menuImages: asTrimmedStringArray(body.menuImages),
      otherImages: asTrimmedStringArray(body.otherImages),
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

    // 사업자등록증: unchanged stored values pass; new/changed need a proof.
    const businessRegistration = resolveSpaceBusinessRegistration(
      body,
      owned.businessRegistration,
      auth.email,
    );
    if (!businessRegistration.ok) {
      return NextResponse.json(
        { ok: false, error: businessRegistration.error },
        { status: 400 },
      );
    }
    fields.businessRegistration = businessRegistration.value;

    // Re-check at save: another account may have claimed the number since
    // the 정보 확인 step.
    if (
      await isBusinessRegistrationHeldByOtherAccount(
        businessRegistration.value.registrationNumber,
        auth.email,
        owned.id,
      )
    ) {
      return NextResponse.json(
        { ok: false, error: BUSINESS_REGISTRATION_INVALID_MESSAGE },
        { status: 400 },
      );
    }

    // Renames must stay unique within the account (the store itself excluded).
    if (await hasDuplicateSpaceName(auth.email, name, owned.id)) {
      return NextResponse.json(
        { ok: false, error: ADMIN_SPACE_DUPLICATE_NAME_MESSAGE },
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

      try {
        await markOwnerSpaceCompletedOnce(space.adminEmail);
      } catch (markError) {
        console.error("owner space completed-once mark failed", markError);
      }

      try {
        await syncReservationRequestsForSpaceChange({
          spaceId: space.id,
          spaceName: space.name,
          adminEmail: space.adminEmail,
          previousAdminEmail: owned.adminEmail,
        });
      } catch (syncError) {
        console.error("reservation sync after owner space PUT failed", syncError);
      }

      revalidatePath(routes.owner);
      revalidatePath(routes.ownerEdit);
      revalidatePath(routes.profileBookmark);
      revalidatePath(routes.profileCalendar);
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.spaceDetail(owned.id));

      return NextResponse.json({ ok: true, space });
    } catch (error) {
      const incomplete = incompleteSpaceErrorMessage(error);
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
