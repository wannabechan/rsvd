import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  ADMIN_SPACE_DUPLICATE_NAME_MESSAGE,
  isOwnerDemotionDeactivated,
} from "@/domain/admin-space";
import { BUSINESS_REGISTRATION_IN_USE_MESSAGE } from "@/domain/business-registration";
import {
  getCatalogSpaceById,
  hasDuplicateSpaceName,
  isBusinessRegistrationHeldByOtherAccount,
  updateCatalogSpace,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import {
  asNonNegInt,
  asNoticeText,
  asStoredSpaceImageUrl,
  asStoredSpaceImageUrlArray,
  incompleteSpaceErrorMessage,
} from "@/lib/admin-space-request";
import { resolveSpaceBusinessRegistration } from "@/lib/business-registration";
import { syncReservationRequestsForSpaceChange } from "@/lib/reservation-request-store";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import {
  isUserStoreConfigured,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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
    const beforeForImages = await getCatalogSpaceById(id);
    const heroImage = asStoredSpaceImageUrl(
      body.heroImage,
      beforeForImages?.heroImage ?? "",
    );

    const fields: AdminSpaceEditableFields = {
      name,
      address,
      addressDetail,
      contact: typeof body.contact === "string" ? body.contact.trim() : "",
      adminEmail:
        typeof body.adminEmail === "string" ? body.adminEmail.trim() : "",
      notices: asNoticeText(body.notices),
      heroImage,
      menuImages: asStoredSpaceImageUrlArray(
        body.menuImages,
        beforeForImages?.menuImages ?? [],
      ),
      otherImages: asStoredSpaceImageUrlArray(
        body.otherImages,
        beforeForImages?.otherImages ?? [],
      ),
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
      const before = beforeForImages;
      if (before && isOwnerDemotionDeactivated(before)) {
        return NextResponse.json(
          {
            ok: false,
            reason: "scheduled-purge",
            error: "삭제 예정 매장은 수정할 수 없습니다.",
          },
          { status: 409 },
        );
      }

      // 사업자등록증: unchanged stored values pass; new/changed need a proof.
      const businessRegistration = resolveSpaceBusinessRegistration(
        body,
        before?.businessRegistration,
        auth.email,
      );
      if (!businessRegistration.ok) {
        return NextResponse.json(
          { ok: false, error: businessRegistration.error },
          { status: 400 },
        );
      }
      fields.businessRegistration = businessRegistration.value;

      // Re-check at save against the store's account (adminEmail): another
      // account may have claimed the number since the 정보 확인 step.
      if (
        await isBusinessRegistrationHeldByOtherAccount(
          businessRegistration.value.registrationNumber,
          fields.adminEmail,
          id,
        )
      ) {
        return NextResponse.json(
          { ok: false, error: BUSINESS_REGISTRATION_IN_USE_MESSAGE },
          { status: 400 },
        );
      }

      // Renames must stay unique within the account (the store itself excluded).
      if (await hasDuplicateSpaceName(fields.adminEmail, name, id)) {
        return NextResponse.json(
          { ok: false, error: ADMIN_SPACE_DUPLICATE_NAME_MESSAGE },
          { status: 400 },
        );
      }

      const space = await updateCatalogSpace(id, fields);
      if (!space) {
        return NextResponse.json(
          { ok: false, error: "공간을 찾을 수 없습니다." },
          { status: 404 },
        );
      }

      try {
        await markOwnerSpaceCompletedOnce(space.adminEmail);
      } catch (markError) {
        console.error("admin space completed-once mark failed", markError);
      }

      try {
        await syncReservationRequestsForSpaceChange({
          spaceId: space.id,
          spaceName: space.name,
          adminEmail: space.adminEmail,
          previousAdminEmail: before?.adminEmail,
        });
      } catch (syncError) {
        console.error("reservation sync after admin space PUT failed", syncError);
      }

      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.spaceDetail(id));
      revalidatePath(routes.profileBookmark);
      revalidatePath(routes.profileCalendar);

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
    console.error("admin space PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "공간 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
