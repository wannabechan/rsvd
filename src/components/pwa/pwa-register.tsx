"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/auth/auth-context";
import {
  isWebPushSupportedInBrowser,
  syncDevicePushSubscriptionToServer,
  syncPwaAppBadge,
} from "@/lib/web-push-client";

const BADGE_POLL_MS = 20_000;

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

    async function refreshBadge() {
      try {
        const res = await fetch("/api/reservation-chat/notices", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok || cancelled) {
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          unreadChatCount?: number;
        };
        if (cancelled || !data.ok) {
          return;
        }
        syncPwaAppBadge(
          typeof data.unreadChatCount === "number" ? data.unreadChatCount : 0,
        );
      } catch {
        // Ignore transient network errors.
      }
    }

    void refreshBadge();
    const timer = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      void refreshBadge();
    }, BADGE_POLL_MS);

    function onFocus() {
      void refreshBadge();
    }
    function onVisible() {
      if (!document.hidden) {
        void refreshBadge();
      }
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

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
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isReady, isLoggedIn, user]);

  return null;
}
