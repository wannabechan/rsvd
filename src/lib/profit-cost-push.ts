/**
 * Best-effort Web Push when staff/supervisor registers a 결제요청 cost.
 * Owner-only recipient; badge = unread reservation-chat count + 1.
 */

import { normalizeEmail } from "@/domain/auth";
import { formatProfitCostAmountDisplay } from "@/domain/profit-management";
import {
  buildProfitPaymentRequestBulkPushPayload,
  buildProfitPaymentRequestPushPayload,
} from "@/domain/web-push";
import { routes } from "@/lib/routes";
import { getHeaderChatNoticeSummaryForUser } from "@/lib/reservation-request-store";
import { listActiveSupervisorSpaceIds } from "@/lib/store-staff";
import { getUserProfile } from "@/lib/user-store";
import { isWebPushConfigured, sendWebPushToUser } from "@/lib/web-push-sender";

async function resolveUnreadChatCountForRecipient(
  email: string,
): Promise<number> {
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

export async function notifyProfitPaymentRequest(input: {
  spaceId: string;
  spaceName: string;
  ownerEmail: string;
  authorEmail: string;
  authorNickname: string;
  account: string;
  amount: number;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const owner = normalizeEmail(input.ownerEmail);
    const author = normalizeEmail(input.authorEmail);
    if (!owner || !author || owner === author) {
      return;
    }
    const unreadChat = await resolveUnreadChatCountForRecipient(owner);
    const payload = buildProfitPaymentRequestPushPayload({
      spaceName: input.spaceName,
      authorNickname: input.authorNickname,
      account: input.account,
      amountLabel: formatProfitCostAmountDisplay(input.amount),
      url: routes.profileProfit,
      tag: `rsvd-profit-pay-${input.spaceId}`,
      badgeCount: unreadChat + 1,
    });
    await sendWebPushToUser(owner, payload);
  } catch (error) {
    console.error("notifyProfitPaymentRequest failed", error);
  }
}

/** One summary push for supervisor bulk unpaid rows (skip when unpaidCount is 0). */
export async function notifyProfitPaymentRequestBulk(input: {
  spaceId: string;
  spaceName: string;
  ownerEmail: string;
  authorEmail: string;
  authorNickname: string;
  unpaidCount: number;
  unpaidTotalAmount: number;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    if (input.unpaidCount < 1) {
      return;
    }
    const owner = normalizeEmail(input.ownerEmail);
    const author = normalizeEmail(input.authorEmail);
    if (!owner || !author || owner === author) {
      return;
    }
    const unreadChat = await resolveUnreadChatCountForRecipient(owner);
    const payload = buildProfitPaymentRequestBulkPushPayload({
      spaceName: input.spaceName,
      authorNickname: input.authorNickname,
      unpaidCount: input.unpaidCount,
      totalAmountLabel: formatProfitCostAmountDisplay(input.unpaidTotalAmount),
      url: routes.profileProfit,
      tag: `rsvd-profit-pay-bulk-${input.spaceId}`,
      badgeCount: unreadChat + 1,
    });
    await sendWebPushToUser(owner, payload);
  } catch (error) {
    console.error("notifyProfitPaymentRequestBulk failed", error);
  }
}
