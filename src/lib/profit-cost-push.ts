/**
 * Best-effort Web Push when staff/supervisor registers a cost
 * (결제요청 or 결제완료). Owner-only recipient; badge = unread
 * reservation-chat count + 1. Owner self-register never pushes.
 */

import { normalizeEmail } from "@/domain/auth";
import { formatProfitCostAmountDisplay } from "@/domain/profit-management";
import {
  buildProfitCostRegisteredBulkPushPayload,
  buildProfitPaymentCompletedBulkPushPayload,
  buildProfitPaymentCompletedPushPayload,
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

export async function notifyProfitCostRegistered(input: {
  spaceId: string;
  spaceName: string;
  ownerEmail: string;
  authorEmail: string;
  authorNickname: string;
  account: string;
  amount: number;
  paymentCompleted: boolean;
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
    const amountLabel = formatProfitCostAmountDisplay(input.amount);
    const payload = input.paymentCompleted
      ? buildProfitPaymentCompletedPushPayload({
          spaceName: input.spaceName,
          authorNickname: input.authorNickname,
          account: input.account,
          amountLabel,
          url: routes.profileProfit,
          tag: `rsvd-profit-paid-${input.spaceId}`,
          badgeCount: unreadChat + 1,
        })
      : buildProfitPaymentRequestPushPayload({
          spaceName: input.spaceName,
          authorNickname: input.authorNickname,
          account: input.account,
          amountLabel,
          url: routes.profileProfit,
          tag: `rsvd-profit-pay-${input.spaceId}`,
          badgeCount: unreadChat + 1,
        });
    await sendWebPushToUser(owner, payload);
  } catch (error) {
    console.error("notifyProfitCostRegistered failed", error);
  }
}

/** One summary push for supervisor bulk creates (skip when no rows). */
export async function notifyProfitCostRegisteredBulk(input: {
  spaceId: string;
  spaceName: string;
  ownerEmail: string;
  authorEmail: string;
  authorNickname: string;
  unpaidCount: number;
  unpaidTotalAmount: number;
  paidCount: number;
  paidTotalAmount: number;
}): Promise<void> {
  try {
    if (!isWebPushConfigured()) {
      return;
    }
    const unpaidCount = Math.max(0, Math.trunc(input.unpaidCount));
    const paidCount = Math.max(0, Math.trunc(input.paidCount));
    if (unpaidCount < 1 && paidCount < 1) {
      return;
    }
    const owner = normalizeEmail(input.ownerEmail);
    const author = normalizeEmail(input.authorEmail);
    if (!owner || !author || owner === author) {
      return;
    }
    const unreadChat = await resolveUnreadChatCountForRecipient(owner);
    const badgeCount = unreadChat + 1;
    const url = routes.profileProfit;

    let payload;
    if (unpaidCount > 0 && paidCount > 0) {
      payload = buildProfitCostRegisteredBulkPushPayload({
        spaceName: input.spaceName,
        authorNickname: input.authorNickname,
        unpaidCount,
        paidCount,
        totalAmountLabel: formatProfitCostAmountDisplay(
          input.unpaidTotalAmount + input.paidTotalAmount,
        ),
        url,
        tag: `rsvd-profit-cost-bulk-${input.spaceId}`,
        badgeCount,
      });
    } else if (paidCount > 0) {
      payload = buildProfitPaymentCompletedBulkPushPayload({
        spaceName: input.spaceName,
        authorNickname: input.authorNickname,
        paidCount,
        totalAmountLabel: formatProfitCostAmountDisplay(input.paidTotalAmount),
        url,
        tag: `rsvd-profit-paid-bulk-${input.spaceId}`,
        badgeCount,
      });
    } else {
      payload = buildProfitPaymentRequestBulkPushPayload({
        spaceName: input.spaceName,
        authorNickname: input.authorNickname,
        unpaidCount,
        totalAmountLabel: formatProfitCostAmountDisplay(
          input.unpaidTotalAmount,
        ),
        url,
        tag: `rsvd-profit-pay-bulk-${input.spaceId}`,
        badgeCount,
      });
    }
    await sendWebPushToUser(owner, payload);
  } catch (error) {
    console.error("notifyProfitCostRegisteredBulk failed", error);
  }
}
