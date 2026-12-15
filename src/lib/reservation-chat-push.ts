/**
 * Best-effort Web Push triggers for reservation chat events.
 * Always computes the recipient's live unread reservation-chat count for the app badge.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  buildNewChatMessagePushPayload,
  buildNewReservationRequestPushPayload,
  buildReservationApproveFailurePushPayload,
  buildReservationDecisionPushPayload,
} from "@/domain/web-push";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { getHeaderChatNoticeSummaryForUser } from "@/lib/reservation-request-store";
import {
  listActiveSupervisorEmailsForSpace,
  listActiveSupervisorSpaceIds,
} from "@/lib/store-staff";
import { getUserProfile } from "@/lib/user-store";
import { isWebPushConfigured, sendWebPushToUser } from "@/lib/web-push-sender";

async function resolveUnreadCountForRecipient(email: string): Promise<number> {
  const [user, supervisorSpaceIds] = await Promise.all([
    getUserProfile(email),
    listActiveSupervisorSpaceIds(email),
  ]);
  const { unreadChatCount } = await getHeaderChatNoticeSummaryForUser({
    email,
    ownerVerified: Boolean(user?.ownerVerified),
    hasActiveSupervisorDesk: supervisorSpaceIds.length > 0,
  });
  return unreadChatCount;
}

export async function notifyReservationChatMessage(input: {
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  asOwner: boolean;
  senderNickname: string;
  messagePreview: string;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const recipients = new Set<string>();
    if (input.asOwner) {
      const guest = normalizeEmail(input.guestEmail);
      if (guest) {
        recipients.add(guest);
      }
    } else {
      const [space, supervisorEmails] = await Promise.all([
        getCatalogSpaceById(input.spaceId),
        listActiveSupervisorEmailsForSpace(input.spaceId),
      ]);
      const owner = normalizeEmail(space?.adminEmail ?? "");
      if (owner) {
        recipients.add(owner);
      }
      for (const email of supervisorEmails) {
        recipients.add(email);
      }
    }
    if (recipients.size === 0) {
      return;
    }
    await Promise.all(
      [...recipients].map(async (recipientEmail) => {
        const badgeCount = await resolveUnreadCountForRecipient(recipientEmail);
        const payload = buildNewChatMessagePushPayload({
          spaceName: input.spaceName,
          senderNickname: input.senderNickname,
          messagePreview: input.messagePreview,
          url: "/profile/chat",
          tag: `rsvd-chat-${input.spaceId}`,
          badgeCount: Math.max(1, badgeCount),
        });
        await sendWebPushToUser(recipientEmail, payload);
      }),
    );
  } catch (error) {
    console.error("notifyReservationChatMessage failed", error);
  }
}

export async function notifyNewReservationRequest(input: {
  spaceId: string;
  spaceName: string;
  guestNickname: string;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const [space, supervisorEmails] = await Promise.all([
      getCatalogSpaceById(input.spaceId),
      listActiveSupervisorEmailsForSpace(input.spaceId),
    ]);
    const recipients = new Set<string>();
    const ownerEmail = normalizeEmail(space?.adminEmail ?? "");
    if (ownerEmail) {
      recipients.add(ownerEmail);
    }
    for (const email of supervisorEmails) {
      recipients.add(email);
    }
    if (recipients.size === 0) {
      return;
    }
    await Promise.all(
      [...recipients].map(async (recipientEmail) => {
        const badgeCount = await resolveUnreadCountForRecipient(recipientEmail);
        const payload = buildNewReservationRequestPushPayload({
          spaceName: input.spaceName,
          guestNickname: input.guestNickname,
          url: "/profile/chat",
          tag: `rsvd-req-${input.spaceId}`,
          badgeCount: Math.max(1, badgeCount),
        });
        await sendWebPushToUser(recipientEmail, payload);
      }),
    );
  } catch (error) {
    console.error("notifyNewReservationRequest failed", error);
  }
}

export async function notifyReservationDecision(input: {
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  decision: "approved" | "rejected" | "cancelled";
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const recipientEmail = normalizeEmail(input.guestEmail);
    if (!recipientEmail) {
      return;
    }
    const badgeCount = await resolveUnreadCountForRecipient(recipientEmail);
    const payload = buildReservationDecisionPushPayload({
      spaceName: input.spaceName,
      decision: input.decision,
      url: "/profile/chat",
      tag: `rsvd-decision-${input.spaceId}`,
      badgeCount: Math.max(1, badgeCount),
    });
    await sendWebPushToUser(recipientEmail, payload);
  } catch (error) {
    console.error("notifyReservationDecision failed", error);
  }
}

/** Guest push after approve failure reset (chat copy stays on the thread). */
export async function notifyReservationApproveFailure(input: {
  spaceId: string;
  spaceName: string;
  guestEmail: string;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const recipientEmail = normalizeEmail(input.guestEmail);
    if (!recipientEmail) {
      return;
    }
    const badgeCount = await resolveUnreadCountForRecipient(recipientEmail);
    const payload = buildReservationApproveFailurePushPayload({
      spaceName: input.spaceName,
      url: "/profile/chat",
      tag: `rsvd-approve-fail-${input.spaceId}`,
      badgeCount: Math.max(1, badgeCount),
    });
    await sendWebPushToUser(recipientEmail, payload);
  } catch (error) {
    console.error("notifyReservationApproveFailure failed", error);
  }
}
