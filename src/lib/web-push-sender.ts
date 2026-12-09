/**
 * Server-side Web Push sender using VAPID credentials.
 * Never throws to callers — push delivery is best-effort.
 */

import * as webpush from "web-push";
import { normalizeEmail } from "@/domain/auth";
import type { WebPushPayload } from "@/domain/web-push";
import {
  listPushSubscriptionsForUser,
  removePushSubscriptionForUser,
} from "@/lib/web-push-store";

const DEFAULT_VAPID_SUBJECT = "mailto:support@reservemembers.com";

let vapidConfigured = false;

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  return key || null;
}

export function isWebPushConfigured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const priv = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  return Boolean(pub && priv);
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) {
    return true;
  }
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const priv = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  if (!pub || !priv) {
    return false;
  }
  const subject =
    process.env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;
  webpush.setVapidDetails(subject, pub, priv);
  vapidConfigured = true;
  return true;
}

export async function sendWebPushToUser(
  recipientEmail: string,
  payload: WebPushPayload,
): Promise<void> {
  try {
    if (!ensureVapidConfigured()) {
      return;
    }
    const email = normalizeEmail(recipientEmail);
    if (!email) {
      return;
    }
    const subscriptions = await listPushSubscriptionsForUser(email);
    if (subscriptions.length === 0) {
      return;
    }
    const serialized = JSON.stringify(payload);
    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              expirationTime: sub.expirationTime,
              keys: sub.keys,
            },
            serialized,
            { TTL: 60 * 60 * 12 },
          );
        } catch (error) {
          const statusCode =
            typeof error === "object" &&
            error !== null &&
            "statusCode" in error
              ? Number((error as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await removePushSubscriptionForUser(email, sub.endpoint);
          } else {
            console.error("web-push sendNotification failed", statusCode, error);
          }
        }
      }),
    );
  } catch (error) {
    console.error("sendWebPushToUser failed", error);
  }
}
