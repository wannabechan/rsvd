"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { GoogleCalendarGuideModal } from "@/components/profile/google-calendar-guide-modal";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  clearGoogleCalendarId,
  fetchGoogleCalendarState,
  saveGoogleCalendarId,
} from "@/data/google-calendar-client";
import {
  GOOGLE_CALENDAR_GUIDE_LABEL,
  GOOGLE_CALENDAR_PLACEHOLDER,
  GOOGLE_CALENDAR_TITLE,
  isGoogleCalendarEligible,
} from "@/domain/google-calendar";

const ACTION_BTN =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-medium transition";
const ACTION_DISABLED =
  "disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg";
const ACTION_PRIMARY = `${ACTION_BTN} bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong ${ACTION_DISABLED}`;
const ACTION_PRIMARY_BUSY = `${ACTION_BTN} bg-rsvd-brand text-rsvd-on-brand disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand`;
const ACTION_SECONDARY = `${ACTION_BTN} border border-rsvd-border bg-rsvd-surface text-rsvd-text hover:bg-rsvd-bg ${ACTION_DISABLED}`;

/**
 * 구글캘린더 연동 (profile): @gmail.com owner accounts with the owner page
 * open only. 삭제 clears the field (and, when a value is saved, stages the
 * removal); 저장 validates the Calendar ID against Google first, or commits
 * the staged removal.
 */
export function GoogleCalendarSection() {
  const { user, isReady } = useAuth();
  const eligible =
    isReady &&
    isGoogleCalendarEligible({
      email: user?.email,
      ownerVerified: user?.ownerVerified,
    });

  const [loaded, setLoaded] = useState(false);
  const [available, setAvailable] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [serviceAccountEmail, setServiceAccountEmail] = useState("");
  const [input, setInput] = useState("");
  const [pendingClear, setPendingClear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!eligible) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const state = await fetchGoogleCalendarState();
      if (cancelled) {
        return;
      }
      if (state?.eligible) {
        setAvailable(true);
        setSavedId(state.calendarId);
        setInput(state.calendarId);
        setServiceAccountEmail(state.serviceAccountEmail);
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [eligible]);

  if (!eligible || !loaded || !available) {
    return null;
  }

  const trimmed = input.trim();
  // Saved value stays locked until 삭제 empties the field (then editable again).
  const inputLocked = savedId.length > 0 && trimmed.length > 0;
  const canSave =
    !saving &&
    (pendingClear || (trimmed.length > 0 && trimmed.toLowerCase() !== savedId));
  const canDelete = !saving && trimmed.length > 0;

  function handleChange(value: string) {
    if (inputLocked) {
      return;
    }
    setInput(value);
    setError(null);
    // Emptying a saved value stages its removal, same as 삭제.
    setPendingClear(value.trim().length === 0 && savedId.length > 0);
  }

  function handleDelete() {
    setError(null);
    setInput("");
    setPendingClear(savedId.length > 0);
  }

  async function handleSave() {
    if (!canSave) {
      return;
    }
    setError(null);
    setSaving(true);
    if (trimmed.length === 0) {
      const result = await clearGoogleCalendarId();
      setSaving(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSavedId("");
      setPendingClear(false);
      return;
    }
    const result = await saveGoogleCalendarId(trimmed);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSavedId(result.calendarId);
    setInput(result.calendarId);
    setPendingClear(false);
  }

  return (
    <section className="mt-8" aria-labelledby="profile-google-calendar-heading">
      <div className="flex items-baseline gap-2">
        <h2
          id="profile-google-calendar-heading"
          className="text-sm font-medium text-rsvd-text"
        >
          {GOOGLE_CALENDAR_TITLE}
        </h2>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="text-xs font-normal text-rsvd-text-muted"
        >
          {GOOGLE_CALENDAR_GUIDE_LABEL}
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="sr-only" htmlFor="profile-google-calendar">
          {GOOGLE_CALENDAR_TITLE}
        </label>
        <input
          id="profile-google-calendar"
          type="text"
          value={input}
          maxLength={254}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={inputLocked}
          aria-readonly={inputLocked}
          placeholder={GOOGLE_CALENDAR_PLACEHOLDER}
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => setError(null)}
          className={`auth-input min-w-0 flex-1 rounded-2xl border border-rsvd-border px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted ${
            inputLocked
              ? "bg-rsvd-bg text-rsvd-text-muted"
              : "bg-rsvd-surface"
          }`}
        />
        <button
          type="button"
          disabled={!canDelete}
          onClick={handleDelete}
          className={ACTION_SECONDARY}
        >
          삭제
        </button>
        <button
          type="button"
          disabled={!canSave}
          aria-busy={saving}
          onClick={() => {
            void handleSave();
          }}
          className={saving ? ACTION_PRIMARY_BUSY : ACTION_PRIMARY}
        >
          {saving ? <ButtonSpinner /> : "저장"}
        </button>
      </div>
      {error ? (
        <p className="mt-2 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      {guideOpen ? (
        <GoogleCalendarGuideModal
          serviceAccountEmail={serviceAccountEmail}
          onClose={() => setGuideOpen(false)}
        />
      ) : null}
    </section>
  );
}
