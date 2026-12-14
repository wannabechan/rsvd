"use client";

import { useEffect, useState } from "react";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  RSV_CLUB_INTEGRATION_CONFIRM_CANCEL,
  RSV_CLUB_INTEGRATION_CONFIRM_DISABLE,
  RSV_CLUB_INTEGRATION_CONFIRM_ENABLE,
  RSV_CLUB_INTEGRATION_CONFIRM_SWITCH,
  RSV_CLUB_INTEGRATION_DESCRIPTION,
  RSV_CLUB_INTEGRATION_LABEL,
  RSV_CLUB_INTEGRATION_LOAD_ERROR,
  RSV_CLUB_INTEGRATION_SAVE_ERROR,
  type RsvClubIntegrationSettings,
} from "@/domain/rsvclub-integration";

export function AdminSettingsPage() {
  const [settings, setSettings] = useState<RsvClubIntegrationSettings | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/admin/settings/rsvclub-integration", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          ok?: boolean;
          settings?: RsvClubIntegrationSettings;
          error?: string;
        };
        if (cancelled || controller.signal.aborted) {
          return;
        }
        if (!response.ok || !data.ok || !data.settings) {
          setError(data.error ?? RSV_CLUB_INTEGRATION_LOAD_ERROR);
          setSettings({ enabled: false, updatedAt: null });
          setLoading(false);
          return;
        }
        setSettings(data.settings);
        setLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!cancelled) {
          setError(RSV_CLUB_INTEGRATION_LOAD_ERROR);
          setSettings({ enabled: false, updatedAt: null });
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  async function confirmSwitch() {
    if (pendingEnabled == null || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/settings/rsvclub-integration", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: pendingEnabled }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        settings?: RsvClubIntegrationSettings;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.settings) {
        setError(data.error ?? RSV_CLUB_INTEGRATION_SAVE_ERROR);
        setSaving(false);
        return;
      }
      setSettings(data.settings);
      setPendingEnabled(null);
      setSaving(false);
    } catch {
      setError(RSV_CLUB_INTEGRATION_SAVE_ERROR);
      setSaving(false);
    }
  }

  const enabled = settings?.enabled === true;

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="text-lg font-medium text-rsvd-text">기본설정</h1>

      <section
        className="mt-6 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4"
        aria-labelledby="rsvclub-integration-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2
              id="rsvclub-integration-heading"
              className="text-sm font-medium text-rsvd-text"
            >
              {RSV_CLUB_INTEGRATION_LABEL}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-rsvd-text-muted">
              {RSV_CLUB_INTEGRATION_DESCRIPTION}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={RSV_CLUB_INTEGRATION_LABEL}
            disabled={loading || saving || settings == null}
            onClick={() => {
              if (settings == null || loading || saving) {
                return;
              }
              setPendingEnabled(!enabled);
            }}
            className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${
              enabled ? "bg-rsvd-brand" : "bg-rsvd-border"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                enabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
        {loading ? (
          <p className="mt-3 text-xs text-rsvd-text-muted" role="status">
            불러오는 중…
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 text-sm text-rsvd-danger" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      {pendingEnabled != null ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rsvclub-integration-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="rsvclub-integration-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {pendingEnabled
                ? RSV_CLUB_INTEGRATION_CONFIRM_ENABLE
                : RSV_CLUB_INTEGRATION_CONFIRM_DISABLE}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (!saving) {
                    setPendingEnabled(null);
                  }
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {RSV_CLUB_INTEGRATION_CONFIRM_CANCEL}
              </button>
              <button
                type="button"
                disabled={saving}
                aria-busy={saving}
                onClick={() => {
                  void confirmSwitch();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  saving
                    ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
                    : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {saving ? (
                  <ButtonSpinner />
                ) : (
                  RSV_CLUB_INTEGRATION_CONFIRM_SWITCH
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
