/**
 * Load Club-native holds for operator-managed linked stores (calendar merge).
 * Successful polls merge into Redis so past Club rows stay after Club drops them.
 * Cron also refreshes all linked spaces so snapshots exist without opening the calendar.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  isOwnerDemotionDeactivated,
  type AdminSpace,
} from "@/domain/admin-space";
import {
  defaultRsvClubHoldsDateRange,
  type RsvClubNativeHold,
} from "@/domain/rsvclub-holds";
import { isRsvClubLinkedSpace } from "@/domain/rsvclub-integration";
import { listCatalogSpaces } from "@/lib/admin-catalog";
import { fetchRsvClubSpaceHolds, isRsvClubApiConfigured } from "@/lib/rsvclub-client";
import { mergeAndPersistRsvClubHolds } from "@/lib/rsvclub-holds-cache-store";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";

function listLinkedActiveClubSpaces(
  spaces: readonly AdminSpace[],
  spaceIds?: ReadonlySet<string> | null,
): AdminSpace[] {
  return spaces.filter((space) => {
    if (isOwnerDemotionDeactivated(space)) {
      return false;
    }
    if (!isRsvClubLinkedSpace(space)) {
      return false;
    }
    if (spaceIds && !spaceIds.has(space.id)) {
      return false;
    }
    return true;
  });
}

async function mergeHoldsForLinkedSpace(input: {
  space: AdminSpace;
  fromDateKey: string;
  toDateKey: string;
}): Promise<{ holds: RsvClubNativeHold[]; fetchFailed: boolean }> {
  const clubId = String(input.space.rsvClubSpaceId ?? "").trim();
  const spaceName = input.space.name.trim() || "매장";
  const result = await fetchRsvClubSpaceHolds(clubId, input.fromDateKey, input.toDateKey, {
    spaceId: input.space.id,
    spaceName,
  });
  if (!result.ok) {
    console.error(
      "Club holds fetch failed",
      input.space.id,
      result.error,
    );
    const cached = await mergeAndPersistRsvClubHolds({
      spaceId: input.space.id,
      spaceName,
      fromDateKey: input.fromDateKey,
      toDateKey: input.toDateKey,
      fetched: null,
    });
    return { holds: cached, fetchFailed: true };
  }
  const holds = await mergeAndPersistRsvClubHolds({
    spaceId: input.space.id,
    spaceName,
    fromDateKey: input.fromDateKey,
    toDateKey: input.toDateKey,
    fetched: result.holds,
  });
  return { holds, fetchFailed: false };
}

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

  const linked = listLinkedActiveClubSpaces(
    await listCatalogSpaces(),
    input.spaceIds,
  );
  if (linked.length === 0) {
    return [];
  }

  const batches = await Promise.all(
    linked.map(async (space) => {
      const { holds } = await mergeHoldsForLinkedSpace({
        space,
        fromDateKey: input.fromDateKey,
        toDateKey: input.toDateKey,
      });
      return holds;
    }),
  );

  return batches.flat();
}

export type SyncAllLinkedRsvClubHoldsResult = {
  spaces: number;
  holds: number;
  fetchErrors: number;
  fromDateKey: string;
  toDateKey: string;
};

/**
 * Background refresh for every linked Club store (cron).
 * Ensures past-day snapshots exist even if nobody opened the owner calendar.
 */
export async function syncAllLinkedRsvClubHoldsCaches(
  now: Date = new Date(),
): Promise<SyncAllLinkedRsvClubHoldsResult> {
  const range = defaultRsvClubHoldsDateRange(now);
  if (!isRsvClubApiConfigured()) {
    return {
      spaces: 0,
      holds: 0,
      fetchErrors: 0,
      fromDateKey: range.fromDateKey,
      toDateKey: range.toDateKey,
    };
  }
  if (!(await isRsvClubIntegrationEnabled())) {
    return {
      spaces: 0,
      holds: 0,
      fetchErrors: 0,
      fromDateKey: range.fromDateKey,
      toDateKey: range.toDateKey,
    };
  }

  const linked = listLinkedActiveClubSpaces(await listCatalogSpaces());
  if (linked.length === 0) {
    return {
      spaces: 0,
      holds: 0,
      fetchErrors: 0,
      fromDateKey: range.fromDateKey,
      toDateKey: range.toDateKey,
    };
  }

  const batches = await Promise.all(
    linked.map((space) =>
      mergeHoldsForLinkedSpace({
        space,
        fromDateKey: range.fromDateKey,
        toDateKey: range.toDateKey,
      }),
    ),
  );

  let holds = 0;
  let fetchErrors = 0;
  for (const batch of batches) {
    holds += batch.holds.length;
    if (batch.fetchFailed) {
      fetchErrors += 1;
    }
  }

  return {
    spaces: linked.length,
    holds,
    fetchErrors,
    fromDateKey: range.fromDateKey,
    toDateKey: range.toDateKey,
  };
}
