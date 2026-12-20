import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  ADMIN_SPACE_DUPLICATE_NAME_MESSAGE,
  adminSpaceRequiredFieldsError,
  adminSpaceRequiredFieldValuesFromEditable,
  nextAdminRegisterInviteHandle,
  SPACE_INVITE_CHANNEL_DEFAULT,
} from "@/domain/admin-space";
import { BUSINESS_REGISTRATION_IN_USE_MESSAGE } from "@/domain/business-registration";
import {
  createCatalogSpace,
  hasDuplicateSpaceName,
  isBusinessRegistrationHeldByOtherAccount,
  listCatalogSpaces,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import {
  asNonNegInt,
  asNoticeText,
  asStoredSpaceImageUrl,
  asStoredSpaceImageUrlArray,
} from "@/lib/admin-space-request";
import { resolveAutoLikerEmailsForNewStore } from "@/lib/auto-like-new-store";
import { resolveSpaceBusinessRegistration } from "@/lib/business-registration";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import {
  isUserStoreConfigured,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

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

    const body = (await request.json()) as Partial<AdminSpaceEditableFields>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const addressDetail =
      typeof body.addressDetail === "string" ? body.addressDetail.trim() : "";
    const heroImage = asStoredSpaceImageUrl(body.heroImage);

    const fields: AdminSpaceEditableFields = {
      name,
      address,
      addressDetail,
      contact: typeof body.contact === "string" ? body.contact.trim() : "",
      adminEmail:
        typeof body.adminEmail === "string" ? body.adminEmail.trim() : "",
      notices: asNoticeText(body.notices),
      heroImage,
      menuImages: asStoredSpaceImageUrlArray(body.menuImages),
      otherImages: asStoredSpaceImageUrlArray(body.otherImages),
      bookingBufferDays: asNonNegInt(body.bookingBufferDays, 0),
      maxBookingDays: asNonNegInt(body.maxBookingDays, 30),
      minPartySize: Math.max(1, asNonNegInt(body.minPartySize, 1)),
      maxPartySize: Math.max(1, asNonNegInt(body.maxPartySize, 6)),
      active: body.active !== false,
    };

    // 사업자등록증: must carry a fresh 국세청 진위확인 proof.
    const businessRegistration = resolveSpaceBusinessRegistration(
      body,
      null,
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
      )
    ) {
      return NextResponse.json(
        { ok: false, error: BUSINESS_REGISTRATION_IN_USE_MESSAGE },
        { status: 400 },
      );
    }

    // Admin-registered stores get a sequential adminregisterNNNNN id.
    const allSpaces = await listCatalogSpaces();
    const inviteHandle = nextAdminRegisterInviteHandle(
      allSpaces.map((space) => space.inviteHandle ?? ""),
    );
    const requiredError = adminSpaceRequiredFieldsError(
      adminSpaceRequiredFieldValuesFromEditable({
        ...fields,
        inviteChannel: SPACE_INVITE_CHANNEL_DEFAULT,
        inviteHandle,
      }),
    );
    if (requiredError) {
      return NextResponse.json(
        { ok: false, error: requiredError },
        { status: 400 },
      );
    }

    if (fields.minPartySize > fields.maxPartySize) {
      return NextResponse.json(
        { ok: false, error: "최소 인원은 최대 인원보다 클 수 없습니다." },
        { status: 400 },
      );
    }

    // Same-account store names must stay unique (whitespace-insensitive).
    if (await hasDuplicateSpaceName(fields.adminEmail, name)) {
      return NextResponse.json(
        { ok: false, error: ADMIN_SPACE_DUPLICATE_NAME_MESSAGE },
        { status: 400 },
      );
    }

    // 단골 of this owner account's earlier stores who kept 자동 등록 on.
    const initialLikerEmails = await resolveAutoLikerEmailsForNewStore(
      fields.adminEmail,
    );
    const space = await createCatalogSpace(fields, {
      inviteChannel: SPACE_INVITE_CHANNEL_DEFAULT,
      inviteHandle,
      initialLikerEmails,
    });
    try {
      await markOwnerSpaceCompletedOnce(space.adminEmail);
    } catch (markError) {
      console.error("admin spaces completed-once mark failed", markError);
    }
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(space.id));

    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("admin space POST failed", error);
    return NextResponse.json(
      { ok: false, error: "공간 생성에 실패했습니다." },
      { status: 500 },
    );
  }
}
