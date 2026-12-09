"use client";

import { useEffect, useState } from "react";
import { WEB_PUSH_SETTINGS_TITLE } from "@/domain/web-push";
import {
  getReadyServiceWorkerRegistration,
  isWebPushSupportedInBrowser,
  syncDevicePushSubscriptionToServer,
  unsubscribeDevicePushFromServer,
} from "@/lib/web-push-client";

type PushToggleStatus =
  | "loading"
  | "unsupported"
  | "unconfigured"
  | "denied"
  | "enabled"
  | "disabled";

export function PushNotificationToggle() {
  const [status, setStatus] = useState<PushToggleStatus>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!isWebPushSupportedInBrowser()) {
        setStatus("unsupported");
        return;
      }
      try {
        const res = await fetch("/api/push/subscription", {
          credentials: "same-origin",
        });
        if (!res.ok || cancelled) {
          setStatus("unconfigured");
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          configured?: boolean;
          publicKey?: string | null;
        };
        if (cancelled) {
          return;
        }
        if (!data.ok || !data.configured || !data.publicKey) {
          setStatus("unconfigured");
          return;
        }
        setPublicKey(data.publicKey);
        if (Notification.permission === "denied") {
          setStatus("denied");
          return;
        }
        const reg = await getReadyServiceWorkerRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (!cancelled) {
          setStatus(
            Notification.permission === "granted" && sub
              ? "enabled"
              : "disabled",
          );
        }
      } catch {
        if (!cancelled) {
          setStatus("unconfigured");
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  if (status === "loading" || status === "unsupported" || status === "unconfigured") {
    return null;
  }

  async function toggle() {
    if (busy || !publicKey) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (status === "enabled") {
        await unsubscribeDevicePushFromServer();
        setStatus("disabled");
      } else {
        const permission =
          Notification.permission === "granted"
            ? "granted"
            : await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "disabled");
          setBusy(false);
          return;
        }
        const ok = await syncDevicePushSubscriptionToServer(publicKey);
        if (!ok) {
          setError("알림 설정을 저장하지 못했습니다.");
        } else {
          setStatus("enabled");
        }
      }
    } catch {
      setError("알림 설정 중 오류가 발생했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const isEnabled = status === "enabled";
  const isDenied = status === "denied";

  return (
    <div className="py-5">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm font-medium text-rsvd-text">
          {WEB_PUSH_SETTINGS_TITLE}
        </p>
        <div className="inline-flex shrink-0 items-center gap-2">
          <span
            className={`text-[0.6875rem] leading-none ${
              isEnabled ? "text-rsvd-text-muted" : "text-rsvd-text"
            }`}
          >
            x
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            aria-label={WEB_PUSH_SETTINGS_TITLE}
            disabled={busy || isDenied}
            onClick={() => {
              void toggle();
            }}
            className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${
              isEnabled ? "bg-rsvd-brand" : "bg-rsvd-border"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                isEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
          <span
            className={`text-[0.6875rem] leading-none ${
              isEnabled ? "text-rsvd-text" : "text-rsvd-text-muted"
            }`}
          >
            o
          </span>
        </div>
      </div>
      {error ? (
        <p className="mt-2 text-xs text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
