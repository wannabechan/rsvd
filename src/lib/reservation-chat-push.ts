/**
 * Best-effort Web Push triggers for reservation chat events.
 * Always computes the recipient's live unread reservation-chat count for the app badge.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  buildNewChatMessagePushPayload,
  buildNewReservationRequestPushPayload,
  buildReservationDecisionPushPayload,
} from "@/domain/web-push";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { getHeaderChatNoticeSummaryForUser } from "@/lib/reservation-request-store";
import { getUserProfile } from "@/lib/user-store";
import { isWebPushConfigured, sendWebPushToUser } from "@/lib/web-push-sender";

async function resolveUnreadCountForRecipient(email: string): Promise<number> {
  const user = await getUserProfile(email);
  const { unreadChatCount } = await getHeaderChatNoticeSummaryForUser({
    email,
    ownerVerified: Boolean(user?.ownerVerified),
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
    let recipientEmail = "";
    if (input.asOwner) {
      recipientEmail = normalizeEmail(input.guestEmail);
    } else {
      const space = await getCatalogSpaceById(input.spaceId);
      recipientEmail = normalizeEmail(space?.adminEmail ?? "");
    }
    if (!recipientEmail) {
      return;
    }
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
    const space = await getCatalogSpaceById(input.spaceId);
    const ownerEmail = normalizeEmail(space?.adminEmail ?? "");
    if (!ownerEmail) {
      return;
    }
    const badgeCount = await resolveUnreadCountForRecipient(ownerEmail);
    const payload = buildNewReservationRequestPushPayload({
      spaceName: input.spaceName,
      guestNickname: input.guestNickname,
      url: "/profile/chat",
      tag: `rsvd-req-${input.spaceId}`,
      badgeCount: Math.max(1, badgeCount),
    });
    await sendWebPushToUser(ownerEmail, payload);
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
