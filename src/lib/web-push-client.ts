"use client";

import { normalizeBadgeCount } from "@/domain/web-push";

type BadgeNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export function syncPwaAppBadge(count: number): void {
  if (typeof navigator === "undefined") {
    return;
  }
  const nav = navigator as BadgeNavigator;
  const normalized = normalizeBadgeCount(count);
  if (normalized > 0) {
    if (typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(normalized).catch(() => {});
    }
    return;
  }
  if (typeof nav.clearAppBadge === "function") {
    void nav.clearAppBadge().catch(() => {});
  }
}

export function isWebPushSupportedInBrowser(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupportedInBrowser()) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration("/");
    if (existing) {
      return existing;
    }
    return await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  } catch {
    return null;
  }
}

export async function syncDevicePushSubscriptionToServer(
  publicKey: string,
): Promise<boolean> {
  const reg = await getReadyServiceWorkerRegistration();
  if (!reg) {
    return false;
  }
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  const res = await fetch("/api/push/subscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return res.ok;
}

export async function unsubscribeDevicePushFromServer(): Promise<boolean> {
  const reg = await getReadyServiceWorkerRegistration();
  if (!reg) {
    return false;
  }
  const sub = await reg.pushManager.getSubscription();
  if (!sub) {
    return true;
  }
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  const res = await fetch("/api/push/subscription", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ endpoint }),
  });
  return res.ok;
}
