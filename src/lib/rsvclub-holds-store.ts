/**
 * Load Club-native holds for operator-managed linked stores (calendar merge).
 * Successful polls merge into Redis so past Club rows stay after Club drops them.
 */

import { normalizeEmail } from "@/domain/auth";
import { isOwnerDemotionDeactivated } from "@/domain/admin-space";
import type { RsvClubNativeHold } from "@/domain/rsvclub-holds";
import { listCatalogSpaces } from "@/lib/admin-catalog";
import { fetchRsvClubSpaceHolds, isRsvClubApiConfigured } from "@/lib/rsvclub-client";
import { mergeAndPersistRsvClubHolds } from "@/lib/rsvclub-holds-cache-store";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";
import { isRsvClubLinkedSpace } from "@/domain/rsvclub-integration";

export async function listLinkedClubHoldsForOperator(input: {
  actorEmail: string;
  /** Restrict to these RSVD space ids when set (staff managed set). */
  spaceIds?: ReadonlySet<string> | null;
  fromDateKey: string;
  toDateKey: string;
}): Promise<RsvClubNativeHold[]> {
  if (!isRsvClubApiConfigured()) {
    return [];
  }
  if (!(await isRsvClubIntegrationEnabled())) {
    return [];
  }

  const actor = normalizeEmail(input.actorEmail);
  if (!actor) {
    return [];
  }

  const spaces = await listCatalogSpaces();
  const linked = spaces.filter((space) => {
    if (isOwnerDemotionDeactivated(space)) {
      return false;
    }
    if (!isRsvClubLinkedSpace(space)) {
      return false;
    }
    if (input.spaceIds && !input.spaceIds.has(space.id)) {
      return false;
    }
    return true;
  });

  if (linked.length === 0) {
    return [];
  }

  const batches = await Promise.all(
    linked.map(async (space) => {
      const clubId = String(space.rsvClubSpaceId ?? "").trim();
      const spaceName = space.name.trim() || "매장";
      const result = await fetchRsvClubSpaceHolds(
        clubId,
        input.fromDateKey,
        input.toDateKey,
        {
          spaceId: space.id,
          spaceName,
        },
      );
      if (!result.ok) {
        console.error(
          "listLinkedClubHoldsForOperator club fetch failed",
          space.id,
          result.error,
        );
        // Fail soft: serve last cached snapshot for the window.
        return mergeAndPersistRsvClubHolds({
          spaceId: space.id,
          spaceName,
          fromDateKey: input.fromDateKey,
          toDateKey: input.toDateKey,
          fetched: null,
        });
      }
      return mergeAndPersistRsvClubHolds({
        spaceId: space.id,
        spaceName,
        fromDateKey: input.fromDateKey,
        toDateKey: input.toDateKey,
        fetched: result.holds,
      });
    }),
  );

  return batches.flat();
}
