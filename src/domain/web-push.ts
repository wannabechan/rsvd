/**
 * Pure domain types, normalization, and copy for Web Push + PWA app badge.
 * Keep free of React/Next/DOM.
 */

export type StoredPushSubscription = {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  updatedAt: string;
};

export type WebPushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  badgeCount: number;
};

export const WEB_PUSH_DEFAULT_TITLE = "rsvd.";
export const WEB_PUSH_SETTINGS_TITLE = "예약챗 푸시 알림";

const MAX_SUBSCRIPTIONS_PER_USER = 10;

const INTERNAL_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".localdomain"];

/**
 * Push endpoints are public browser push services (FCM, Mozilla, Apple, WNS, …).
 * Reject anything that could point the server at private or internal targets:
 * non-https, explicit ports, credentials, IP literals, single-label or internal hosts.
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.startsWith("[") || host.includes(":")) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return false;
  }
  return !INTERNAL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function normalizePushSubscriptionInput(
  raw: unknown,
  nowIso = new Date().toISOString(),
): StoredPushSubscription | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const endpoint =
    typeof obj.endpoint === "string" ? obj.endpoint.trim() : "";
  if (!endpoint || !isAllowedPushEndpoint(endpoint)) {
    return null;
  }
  const keysRaw = obj.keys;
  if (!keysRaw || typeof keysRaw !== "object") {
    return null;
  }
  const keys = keysRaw as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys.auth === "string" ? keys.auth.trim() : "";
  if (!p256dh || !auth) {
    return null;
  }
  const expirationTime =
    typeof obj.expirationTime === "number" && Number.isFinite(obj.expirationTime)
      ? obj.expirationTime
      : null;
  return {
    endpoint,
    expirationTime,
    keys: { p256dh, auth },
    updatedAt: nowIso,
  };
}

export function mergePushSubscriptions(
  existing: readonly StoredPushSubscription[],
  incoming: StoredPushSubscription,
): StoredPushSubscription[] {
  const filtered = existing.filter((item) => item.endpoint !== incoming.endpoint);
  return [incoming, ...filtered].slice(0, MAX_SUBSCRIPTIONS_PER_USER);
}

export function normalizeBadgeCount(count: number): number {
  if (!Number.isFinite(count) || count <= 0) {
    return 0;
  }
  return Math.min(99, Math.floor(count));
}

export function buildNewChatMessagePushPayload(input: {
  spaceName: string;
  senderNickname: string;
  messagePreview: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const sender = input.senderNickname.trim();
  const preview = input.messagePreview.trim().replace(/\s+/g, " ");
  const clipped = preview.length > 80 ? `${preview.slice(0, 79)}…` : preview;
  const title = sender ? `${space} · ${sender}` : space;
  const body = clipped || "새 예약챗 메시지가 도착했습니다.";
  return {
    title,
    body,
    url: input.url || "/profile/chat",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

export function buildNewReservationRequestPushPayload(input: {
  spaceName: string;
  guestNickname: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const guest = input.guestNickname.trim() || "손님";
  return {
    title: `${space} 예약 요청`,
    body: `${guest}님의 새 예약 요청이 도착했습니다.`,
    url: input.url || "/profile/chat",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

export function buildReservationDecisionPushPayload(input: {
  spaceName: string;
  decision: "approved" | "rejected" | "cancelled";
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const body =
    input.decision === "approved"
      ? `${space} 예약이 확정되었습니다.`
      : input.decision === "rejected"
        ? `${space} 예약 요청이 거절되었습니다.`
        : `${space} 예약이 취소되었습니다.`;
  return {
    title: space,
    body,
    url: input.url || "/profile/chat",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Guest push when owner approve fails and the request is reset. */
export function buildReservationApproveFailurePushPayload(input: {
  spaceName: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  return {
    title: space,
    body: "예약 요청 실패",
    url: input.url || "/profile/chat",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Staff/supervisor 결제요청 → store owner only. */
export function buildProfitPaymentRequestPushPayload(input: {
  spaceName: string;
  authorNickname: string;
  account: string;
  amountLabel: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const author = input.authorNickname.trim() || "스태프";
  const account = input.account.trim();
  const amount = input.amountLabel.trim();
  const detail = [account, amount ? `${amount}원` : ""]
    .filter(Boolean)
    .join(" ");
  const body = detail
    ? `${author}님이 ${detail} 결제요청`
    : `${author}님이 결제요청을 등록했습니다.`;
  return {
    title: `${space} 결제 요청`,
    body,
    url: input.url || "/profile/profit",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Supervisor 결제완료 등록 → store owner only. */
export function buildProfitPaymentCompletedPushPayload(input: {
  spaceName: string;
  authorNickname: string;
  account: string;
  amountLabel: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const author = input.authorNickname.trim() || "스태프";
  const account = input.account.trim();
  const amount = input.amountLabel.trim();
  const detail = [account, amount ? `${amount}원` : ""]
    .filter(Boolean)
    .join(" ");
  const body = detail
    ? `${author}님이 ${detail} 결제완료`
    : `${author}님이 결제완료 비용을 등록했습니다.`;
  return {
    title: `${space} 결제 완료`,
    body,
    url: input.url || "/profile/profit",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Supervisor bulk 결제요청 summary → store owner only. */
export function buildProfitPaymentRequestBulkPushPayload(input: {
  spaceName: string;
  authorNickname: string;
  unpaidCount: number;
  totalAmountLabel: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const author = input.authorNickname.trim() || "스태프";
  const count = Math.max(0, Math.trunc(input.unpaidCount));
  const amount = input.totalAmountLabel.trim();
  const body = amount
    ? `${author}님이 결제요청 ${count}건 (합계 ${amount}원) 등록`
    : `${author}님이 결제요청 ${count}건 등록`;
  return {
    title: `${space} 결제 요청`,
    body,
    url: input.url || "/profile/profit",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Supervisor bulk 결제완료 summary → store owner only. */
export function buildProfitPaymentCompletedBulkPushPayload(input: {
  spaceName: string;
  authorNickname: string;
  paidCount: number;
  totalAmountLabel: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const author = input.authorNickname.trim() || "스태프";
  const count = Math.max(0, Math.trunc(input.paidCount));
  const amount = input.totalAmountLabel.trim();
  const body = amount
    ? `${author}님이 결제완료 ${count}건 (합계 ${amount}원) 등록`
    : `${author}님이 결제완료 ${count}건 등록`;
  return {
    title: `${space} 결제 완료`,
    body,
    url: input.url || "/profile/profit",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}

/** Supervisor bulk mixed 결제요청 + 결제완료 summary → store owner only. */
export function buildProfitCostRegisteredBulkPushPayload(input: {
  spaceName: string;
  authorNickname: string;
  unpaidCount: number;
  paidCount: number;
  totalAmountLabel: string;
  url: string;
  tag: string;
  badgeCount: number;
}): WebPushPayload {
  const space = input.spaceName.trim() || WEB_PUSH_DEFAULT_TITLE;
  const author = input.authorNickname.trim() || "스태프";
  const unpaid = Math.max(0, Math.trunc(input.unpaidCount));
  const paid = Math.max(0, Math.trunc(input.paidCount));
  const total = unpaid + paid;
  const amount = input.totalAmountLabel.trim();
  const body = amount
    ? `${author}님이 비용 ${total}건 등록 (결제요청 ${unpaid}건, 결제완료 ${paid}건, 합계 ${amount}원)`
    : `${author}님이 비용 ${total}건 등록 (결제요청 ${unpaid}건, 결제완료 ${paid}건)`;
  return {
    title: `${space} 비용 등록`,
    body,
    url: input.url || "/profile/profit",
    tag: input.tag,
    badgeCount: normalizeBadgeCount(input.badgeCount),
  };
}
