"use client";

import { useEffect, useState } from "react";
import {
  OWNER_PLAYLIST_CANCEL_LABEL,
  OWNER_PLAYLIST_DELETE_LABEL,
  OWNER_PLAYLIST_MODAL_BODY,
  OWNER_PLAYLIST_MODAL_TITLE,
  OWNER_PLAYLIST_SAVE_LABEL,
  OWNER_PLAYLIST_URL_PLACEHOLDER,
  type OwnerPlaylistLink,
} from "@/domain/owner-playlist";
import { ButtonSpinner } from "@/components/ui/button-spinner";

type OwnerPlaylistModalProps = {
  open: boolean;
  spaceId: string;
  initialUrl?: string;
  onClose: () => void;
  onSaved: (playlist: OwnerPlaylistLink) => void;
};

export function OwnerPlaylistModal({
  open,
  spaceId,
  initialUrl = "",
  onClose,
  onSaved,
}: OwnerPlaylistModalProps) {
  const [url, setUrl] = useState(initialUrl);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    // Re-open shows the last valid saved link.
    setUrl(initialUrl);
    setSaving(false);
  }, [open, initialUrl]);

  useEffect(() => {
    if (!open || saving) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, saving, onClose]);

  if (!open) {
    return null;
  }

  async function handleSave() {
    if (saving || !spaceId) {
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/owner/space/playlist", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spaceId, url }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        valid?: boolean;
        musicPlaylist?: OwnerPlaylistLink;
      };
      if (response.ok && data.ok && data.valid && data.musicPlaylist) {
        onSaved(data.musicPlaylist);
        onClose();
        return;
      }
      // Invalid or soft-fail: keep the previous saved link, just close.
      onClose();
    } catch {
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-label={OWNER_PLAYLIST_MODAL_TITLE}
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="flex w-full max-w-[380px] flex-col gap-4 rounded-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg">
        <h2 className="text-center text-sm font-medium text-rsvd-text">
          {OWNER_PLAYLIST_MODAL_TITLE}
        </h2>
        <p className="text-sm leading-relaxed text-rsvd-text">
          {OWNER_PLAYLIST_MODAL_BODY}
        </p>
        <label className="block">
          <span className="sr-only">{OWNER_PLAYLIST_URL_PLACEHOLDER}</span>
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={url}
            disabled={saving}
            placeholder={OWNER_PLAYLIST_URL_PLACEHOLDER}
            onFocus={() => {
              setUrl("");
            }}
            onChange={(event) => setUrl(event.target.value)}
            className="w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3 py-2.5 text-sm text-rsvd-text outline-none placeholder:text-rsvd-text-muted focus:outline focus:outline-2 focus:outline-offset-3 focus:outline-[var(--rsvd-focus)] disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl border border-rsvd-brand bg-rsvd-surface text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {OWNER_PLAYLIST_CANCEL_LABEL}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setUrl("");
            }}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl border border-rsvd-brand bg-rsvd-surface text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {OWNER_PLAYLIST_DELETE_LABEL}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
            className="inline-flex h-11 min-w-0 flex-[2] items-center justify-center rounded-xl bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {saving ? (
              <ButtonSpinner tone="on-brand" />
            ) : (
              OWNER_PLAYLIST_SAVE_LABEL
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
