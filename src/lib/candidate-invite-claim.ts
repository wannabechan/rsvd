/**
 * Resolve a scanned 단골집 등록 QR for the signed-in account.
 *
 * - Account already has a finished store → "already-family" (notice only).
 * - Otherwise → mark 사장님 인증 + ensure a draft store (inactive, invite id
 *   adminregisterNNNNN, requester registered as the founding 단골). The owner
 *   then finishes the normal 매장 정보 입력 flow, same as a code-verified owner.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  nextAdminRegisterInviteHandle,
  isOwnerSpaceInfoComplete,
  SPACE_INVITE_CHANNEL_DEFAULT,
} from "@/domain/admin-space";
import {
  candidateInviteOutcomeForOwner,
  type CandidateInviteClaimOutcome,
} from "@/domain/candidate-invite-landing";
import {
  ensureCatalogSpaceForCandidate,
  listCatalogSpaces,
  listCatalogSpacesByAdminEmail,
  setCatalogUserGrade,
} from "@/lib/admin-catalog";
import {
  lockCandidateInviteClaim,
  readCandidateInviteScan,
} from "@/lib/candidate-invite-token";
import { markOwnerVerified } from "@/lib/user-store";

export async function claimCandidateInvite(
  token: string,
  ownerEmail: string,
): Promise<{
  outcome: CandidateInviteClaimOutcome;
  /** Set when a store was created, so callers can revalidate lists. */
  changed: boolean;
}> {
  const owner = normalizeEmail(ownerEmail);
  const scan = await readCandidateInviteScan(token);
  if (!scan) {
    return { outcome: "expired", changed: false };
  }
  if (normalizeEmail(scan.requesterEmail) === owner) {
    return { outcome: "self", changed: false };
  }

  const owned = await listCatalogSpacesByAdminEmail(owner);
  const outcome = candidateInviteOutcomeForOwner({
    completedStoreCount: owned.filter(isOwnerSpaceInfoComplete).length,
  });
  if (outcome === "already-family") {
    return { outcome, changed: false };
  }

  const lock = await lockCandidateInviteClaim(token, owner);
  if (!lock.ok) {
    return { outcome: "expired", changed: false };
  }

  await markOwnerVerified(owner, { source: "qr-invite" });
  await setCatalogUserGrade(owner, "owner");

  // A repeat claim (or an earlier draft) keeps its store; never duplicate.
  const hasDraft = owned.length > 0;
  if (!hasDraft && lock.first) {
    const allSpaces = await listCatalogSpaces();
    await ensureCatalogSpaceForCandidate({
      email: owner,
      channel: SPACE_INVITE_CHANNEL_DEFAULT,
      handle: nextAdminRegisterInviteHandle(
        allSpaces.map((space) => space.inviteHandle ?? ""),
      ),
      foundingApplicantEmail: scan.requesterEmail,
    });
  }

  return { outcome: "claimed", changed: true };
}
