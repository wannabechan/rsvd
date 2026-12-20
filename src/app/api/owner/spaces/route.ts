import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  ADMIN_SPACE_DUPLICATE_NAME_MESSAGE,
  adminSpaceRequiredFieldsError,
  adminSpaceRequiredFieldValuesFromEditable,
  inviteHandleFromSpaceName,
  nextAdditionalStoreInviteHandle,
  normalizeWeeklyHoursInput,
  SPACE_INVITE_CHANNEL_DEFAULT,
} from "@/domain/admin-space";
import { BUSINESS_REGISTRATION_IN_USE_MESSAGE } from "@/domain/business-registration";
import {
  createCatalogSpace,
  hasDuplicateSpaceName,
  isBusinessRegistrationHeldByOtherAccount,
  listCatalogSpaces,
  listCatalogSpacesByAdminEmail,
  type AdminSpaceEditableFields,
} from "@/lib/admin-catalog";
import {
  asNonNegInt,
  asNoticeText,
  asStoredSpaceImageUrl,
  asStoredSpaceImageUrlArray,
  incompleteSpaceErrorMessage,
} from "@/lib/admin-space-request";
import { resolveAutoLikerEmailsForNewStore } from "@/lib/auto-like-new-store";
import { resolveSpaceBusinessRegistration } from "@/lib/business-registration";
import { routes } from "@/lib/routes";
import {
  requireOwnerSession,
  requireStoreOperatorSession,
} from "@/lib/session";
import { isStoredSpaceImageUrl } from "@/lib/space-image-store";
import { listActiveSupervisorSpaceIds } from "@/lib/store-staff";
import {
  isUserStoreConfigured,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

/**
 * Stores for 사장님홈:
 * - verified owner → owned stores
 * - active supervisor (only) → supervised stores
 */
export async function GET() {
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

    if (auth.user.ownerVerified) {
      const spaces = await listCatalogSpacesByAdminEmail(auth.email);
      return NextResponse.json({ ok: true, spaces });
    }

    const [supervisedIds, catalog] = await Promise.all([
      listActiveSupervisorSpaceIds(auth.email),
      listCatalogSpaces(),
    ]);
    const byId = new Map(catalog.map((space) => [space.id, space]));
    const spaces = supervisedIds
      .map((id) => byId.get(id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row));
    return NextResponse.json({ ok: true, spaces });
  } catch (error) {
    console.error("owner spaces GET failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 정보를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

/**
 * Add a new store to the owner account (사장님 홈 + 버튼).
 * The invitation is already complete, so this is a normal full-info
 * create: every required field must pass; the invite handle is
 * auto-derived from the store name like other creates.
 */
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

    const body = (await request.json()) as Partial<AdminSpaceEditableFields>;

    const fields: AdminSpaceEditableFields = {
      name: typeof body.name === "string" ? body.name.trim() : "",
      address: typeof body.address === "string" ? body.address.trim() : "",
      addressDetail:
        typeof body.addressDetail === "string"
          ? body.addressDetail.trim()
          : "",
      contact: typeof body.contact === "string" ? body.contact.trim() : "",
      // Always the signed-in owner account.
      adminEmail: auth.email,
      notices: asNoticeText(body.notices),
      heroImage: asStoredSpaceImageUrl(body.heroImage),
      // Only our own stored images; "" = follow the owner account's image.
      profileImage:
        typeof body.profileImage === "string" &&
        isStoredSpaceImageUrl(body.profileImage)
          ? body.profileImage.trim()
          : "",
      menuImages: asStoredSpaceImageUrlArray(body.menuImages),
      otherImages: asStoredSpaceImageUrlArray(body.otherImages),
      bookingBufferDays: asNonNegInt(body.bookingBufferDays, 0),
      maxBookingDays: asNonNegInt(body.maxBookingDays, 30),
      minPartySize: Math.max(1, asNonNegInt(body.minPartySize, 1)),
      maxPartySize: Math.max(1, asNonNegInt(body.maxPartySize, 6)),
      active: body.active !== false,
    };

    if (fields.minPartySize > fields.maxPartySize) {
      return NextResponse.json(
        { ok: false, error: "최소 인원은 최대 인원보다 클 수 없습니다." },
        { status: 400 },
      );
    }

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

    // Re-check at save: another account may have claimed the number since
    // the 정보 확인 step.
    if (
      await isBusinessRegistrationHeldByOtherAccount(
        businessRegistration.value.registrationNumber,
        auth.email,
      )
    ) {
      return NextResponse.json(
        { ok: false, error: BUSINESS_REGISTRATION_IN_USE_MESSAGE },
        { status: 400 },
      );
    }

    // 2nd+ store: stored invite id = first store's id + 5-digit sequence.
    // (Newest first, so the last row is the owner's original store.)
    const owned = await listCatalogSpacesByAdminEmail(auth.email);
    const original = owned[owned.length - 1];
    let inviteChannel = SPACE_INVITE_CHANNEL_DEFAULT;
    let inviteHandle = inviteHandleFromSpaceName(fields.name);
    if (original) {
      const allSpaces = await listCatalogSpaces();
      inviteChannel = original.inviteChannel?.trim() || inviteChannel;
      inviteHandle = nextAdditionalStoreInviteHandle(
        original.inviteHandle?.trim() ||
          inviteHandleFromSpaceName(original.name),
        allSpaces.map((space) => space.inviteHandle ?? ""),
      );
    }

    // Full-info create: every required field must be present.
    const requiredError = adminSpaceRequiredFieldsError(
      adminSpaceRequiredFieldValuesFromEditable({
        ...fields,
        inviteChannel,
        inviteHandle,
      }),
    );
    if (requiredError) {
      return NextResponse.json(
        { ok: false, error: requiredError },
        { status: 400 },
      );
    }

    // Same-account store names must stay unique (whitespace-insensitive).
    if (await hasDuplicateSpaceName(auth.email, fields.name)) {
      return NextResponse.json(
        { ok: false, error: ADMIN_SPACE_DUPLICATE_NAME_MESSAGE },
        { status: 400 },
      );
    }

    try {
      // 이전 매장 정보 복사 시 영업시간만 함께 반영합니다 (예외일은 제외).
      const rawWeeklyHours = (body as { weeklyHours?: unknown }).weeklyHours;
      let weeklyHours = undefined;
      if (rawWeeklyHours !== undefined) {
        weeklyHours = normalizeWeeklyHoursInput(rawWeeklyHours);
        if (!weeklyHours) {
          return NextResponse.json(
            { ok: false, error: "시간대 값이 올바르지 않습니다." },
            { status: 400 },
          );
        }
      }
      // 단골 who kept 자동 등록 on follow this owner's new store.
      const initialLikerEmails = await resolveAutoLikerEmailsForNewStore(
        auth.email,
      );
      const space = await createCatalogSpace(fields, {
        inviteChannel,
        inviteHandle,
        weeklyHours,
        initialLikerEmails,
      });
      try {
        await markOwnerSpaceCompletedOnce(space.adminEmail);
      } catch (markError) {
        console.error("owner spaces completed-once mark failed", markError);
      }
      revalidatePath(routes.owner);
      revalidatePath(routes.adminSpaces);
      revalidatePath(routes.spaceList);
      revalidatePath(routes.spaceDetail(space.id));
      return NextResponse.json({ ok: true, space });
    } catch (error) {
      const incomplete = incompleteSpaceErrorMessage(error);
      if (incomplete) {
        return NextResponse.json(
          { ok: false, error: incomplete },
          { status: 400 },
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("owner space POST failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
