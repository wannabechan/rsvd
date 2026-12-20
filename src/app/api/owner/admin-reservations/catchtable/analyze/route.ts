import { NextResponse } from "next/server";
import {
  CATCHTABLE_CANCEL_NONE_TEXT,
  CATCHTABLE_PARSE_FAIL_TEXT,
  CATCHTABLE_PROCESS_ERROR_TEXT,
  draftFromCatchtableAiJson,
  formatCatchtableSlotBlockedText,
  isCatchtableDraftComplete,
  mergeCatchtableDrafts,
  extractCatchtableStoreName,
  parseCatchtableMessage,
  type CatchtableReservationDraft,
} from "@/domain/catchtable-message";
import { normalizeEmail } from "@/domain/auth";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import {
  createEmptySpaceBooking,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import {
  clampPartySizeWithRsvClubMax,
  isRsvClubLinkedSpace,
} from "@/domain/rsvclub-integration";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import {
  findCatchtableCancelMatches,
  resolveCatchtableSlotBlock,
  resolveCatchtableStoreGate,
} from "@/lib/catchtable-admin";
import { enrichCatchtableNoticeWithAi } from "@/lib/catchtable-message-ai";
import {
  getSpaceOccupancyWithClosures,
  getSpaceOccupancyWithClosuresForCatchtable,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { resolveRsvClubSpaceById } from "@/lib/rsvclub-client";
import { requireStoreOperatorSession } from "@/lib/session";
import { isActiveSupervisorForSpace } from "@/lib/store-staff";

function bookingFromSpace(space: {
  bookingBufferDays?: number;
  maxBookingDays?: number;
  minPartySize?: number;
  maxPartySize?: number;
  rsvClubIntegrationEnabled?: boolean;
  rsvClubMaxCapacity?: number;
  weeklyHours: SpaceBookingRules["weeklyHours"];
  exceptions?: SpaceBookingRules["exceptions"];
}): SpaceBookingRules {
  const base = createEmptySpaceBooking();
  const minPartySize = Math.max(1, Number(space.minPartySize) || base.minPartySize);
  const maxPartySize = Math.max(
    minPartySize,
    Number(space.maxPartySize) || base.maxPartySize,
  );
  const party = space.rsvClubIntegrationEnabled
    ? clampPartySizeWithRsvClubMax(
        minPartySize,
        maxPartySize,
        space.rsvClubMaxCapacity,
      )
    : { minPartySize, maxPartySize };
  return {
    bookingBufferDays: Number(space.bookingBufferDays) || base.bookingBufferDays,
    maxBookingDays: Number(space.maxBookingDays) || base.maxBookingDays,
    minPartySize: party.minPartySize,
    maxPartySize: party.maxPartySize,
    weeklyHours: space.weeklyHours ?? base.weeklyHours,
    exceptions: space.exceptions ?? [],
  };
}

/**
 * POST — parse Catchtable Kakao paste (rule → AI fallback) and return
 * create confirm card / lead-day exception / cancel matches / slot block.
 */
export async function POST(request: Request) {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireStoreOperatorSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as {
      spaceId?: unknown;
      message?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const message = typeof body.message === "string" ? body.message : "";
    const space = spaceId ? await getCatalogSpaceById(spaceId) : null;
    if (!space || !isOwnerSpaceInfoComplete(space)) {
      return NextResponse.json(
        { ok: false, error: "완성된 매장에서만 사용할 수 있습니다." },
        { status: 400 },
      );
    }

    const adminEmail = normalizeEmail(space.adminEmail);
    const actor = normalizeEmail(auth.email);
    const isOwner = Boolean(auth.user.ownerVerified && adminEmail === actor);
    const isSupervisor =
      !isOwner && (await isActiveSupervisorForSpace(space.id, actor));
    if (!isOwner && !isSupervisor) {
      return NextResponse.json(
        { ok: false, error: "해당 매장에 대한 권한이 없습니다." },
        { status: 403 },
      );
    }

    const parsed = parseCatchtableMessage(message);
    let draft: CatchtableReservationDraft | null = parsed.ok ? parsed.draft : null;
    let confidence = parsed.ok ? parsed.confidence : ("low" as const);
    let aiStoreName = "";
    let aiAttempted = false;

    if (
      !draft ||
      !isCatchtableDraftComplete(draft) ||
      confidence === "low" ||
      !extractCatchtableStoreName(message)
    ) {
      aiAttempted = true;
      const aiNotice = await enrichCatchtableNoticeWithAi({
        message,
        fallbackKind: draft?.kind ?? null,
      });
      if (aiNotice) {
        aiStoreName = aiNotice.storeName;
        const aiDraft = aiNotice.draft;
        if (aiDraft) {
          draft = draft ? mergeCatchtableDrafts(draft, aiDraft) : aiDraft;
          if (!isCatchtableDraftComplete(draft)) {
            const repaired = draftFromCatchtableAiJson(aiDraft, draft.kind);
            if (repaired && isCatchtableDraftComplete(repaired)) {
              draft = repaired;
            }
          }
          confidence = isCatchtableDraftComplete(draft) ? "high" : "low";
        }
      }
    }

    if (!draft || !isCatchtableDraftComplete(draft)) {
      return NextResponse.json({
        ok: false,
        error: CATCHTABLE_PARSE_FAIL_TEXT,
        parseFailed: true,
      });
    }

    const spaceName = space.name.trim() || "매장";
    const storeGate = await resolveCatchtableStoreGate({
      message,
      selectedStoreName: spaceName,
      aiStoreName,
      aiAttempted,
    });
    if (!storeGate.ok) {
      if ("storeMismatch" in storeGate) {
        return NextResponse.json({
          ok: false,
          storeMismatch: true,
          selectedStoreName: storeGate.selectedStoreName,
          messageStoreName: storeGate.messageStoreName,
        });
      }
      return NextResponse.json({
        ok: false,
        error: CATCHTABLE_PARSE_FAIL_TEXT,
        parseFailed: true,
      });
    }

    if (draft.kind === "cancel") {
      const matches = await findCatchtableCancelMatches({
        spaceId: space.id,
        adminEmail,
        dateKey: draft.dateKey,
        time: draft.time,
        contactPhone: draft.contactPhone,
      });
      if (matches.length === 0) {
        return NextResponse.json({
          ok: false,
          error: CATCHTABLE_CANCEL_NONE_TEXT,
          parseFailed: false,
          kind: "cancel",
          draft,
        });
      }
      return NextResponse.json({
        ok: true,
        kind: "cancel",
        draft,
        matches,
      });
    }

    const booking = bookingFromSpace(space);
    let occupancy;
    let closures;
    if (isRsvClubLinkedSpace(space)) {
      const loaded = await getSpaceOccupancyWithClosuresForCatchtable(space.id);
      if (!loaded.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: CATCHTABLE_PROCESS_ERROR_TEXT,
            processError: true,
          },
          { status: 503 },
        );
      }
      occupancy = loaded.occupancy;
      closures = loaded.closures;
    } else {
      const loaded = await getSpaceOccupancyWithClosures(space.id);
      occupancy = loaded.occupancy;
      closures = loaded.closures;
    }

    let clubLeadDays: number | null = null;
    if (isRsvClubLinkedSpace(space)) {
      const clubId = String(space.rsvClubSpaceId ?? "").trim();
      const club = clubId ? await resolveRsvClubSpaceById(clubId) : null;
      if (!club?.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: CATCHTABLE_PROCESS_ERROR_TEXT,
            processError: true,
          },
          { status: 503 },
        );
      }
      if (club.space.reservationLeadDays != null) {
        clubLeadDays = club.space.reservationLeadDays;
      }
    }

    const slot = resolveCatchtableSlotBlock({
      draft,
      booking,
      occupancy,
      closures,
      spaceName,
      clubLeadDays,
    });

    if (slot.leadDayException && slot.summary) {
      return NextResponse.json({
        ok: true,
        kind: "create",
        draft,
        summary: slot.summary,
        guestEmail: slot.guestEmail,
        guestNickname: slot.guestNickname,
        contactPhone: slot.contactPhone,
        leadDayException: slot.leadDayException,
      });
    }

    if (!slot.ok || !slot.summary) {
      const reasonLabel = slot.reasonLabel || "예약 불가";
      return NextResponse.json({
        ok: false,
        error: formatCatchtableSlotBlockedText(reasonLabel),
        slotBlocked: true,
        kind: "create",
        draft,
      });
    }

    return NextResponse.json({
      ok: true,
      kind: "create",
      draft,
      summary: slot.summary,
      guestEmail: slot.guestEmail,
      guestNickname: slot.guestNickname,
      contactPhone: slot.contactPhone,
    });
  } catch (error) {
    console.error("catchtable analyze POST failed", error);
    return NextResponse.json(
      { ok: false, error: CATCHTABLE_PARSE_FAIL_TEXT, parseFailed: true },
      { status: 500 },
    );
  }
}
