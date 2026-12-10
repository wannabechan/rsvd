"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { subscribeChatNoticePoller } from "@/lib/chat-notice-poller";
import {
  isWebPushSupportedInBrowser,
  syncDevicePushSubscriptionToServer,
  syncPwaAppBadge,
} from "@/lib/web-push-client";

/**
 * Registers the PWA service worker, keeps the OS app badge synced with unread
 * reservation-chat count, and silently syncs an already-granted Web Push subscription.
 */
export function PwaRegister() {
  const { isReady, isLoggedIn, user } = useAuth();

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) {
      return;
    }
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Ignore registration failures (e.g. private browsing / WebView restrictions).
      });
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn || !user) {
      syncPwaAppBadge(0);
      return;
    }

    let cancelled = false;
    const unsubscribe = subscribeChatNoticePoller(
      { fast: false },
      ({ unreadChatCount }) => {
        if (!cancelled) {
          syncPwaAppBadge(unreadChatCount);
        }
      },
    );

    // If user already granted notification permission on this device, keep subscription synced.
    if (isWebPushSupportedInBrowser() && Notification.permission === "granted") {
      void fetch("/api/push/subscription", { credentials: "same-origin" })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: {
              ok?: boolean;
              configured?: boolean;
              publicKey?: string | null;
            } | null,
          ) => {
            if (cancelled || !data?.ok || !data.configured || !data.publicKey) {
              return;
            }
            return syncDevicePushSubscriptionToServer(data.publicKey);
          },
        )
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isReady, isLoggedIn, user]);

  return null;
}
