"use client";

import { useEffect, useState } from "react";
import {
  GOOGLE_CALENDAR_GUIDE_NOTES,
  GOOGLE_CALENDAR_GUIDE_STEPS,
  GOOGLE_CALENDAR_GUIDE_TITLE,
} from "@/domain/google-calendar";

type GoogleCalendarGuideModalProps = {
  /** Address owners must share their calendar with. Empty = not configured. */
  serviceAccountEmail: string;
  onClose: () => void;
};

const COPIED_RESET_MS = 2000;

/** “캘린더 연동 방법” help: how to find the values to enter. */
export function GoogleCalendarGuideModal({
  serviceAccountEmail,
  onClose,
}: GoogleCalendarGuideModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(serviceAccountEmail);
      setCopied(true);
    } catch {
      // Clipboard blocked — the address stays selectable in the box.
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-calendar-guide-title"
    >
      <div className="flex max-h-[85dvh] w-full max-w-sm flex-col rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        <p
          id="google-calendar-guide-title"
          className="text-center text-sm font-medium text-rsvd-text"
        >
          {GOOGLE_CALENDAR_GUIDE_TITLE}
        </p>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1 text-sm text-rsvd-text">
          <ol className="space-y-4">
            {GOOGLE_CALENDAR_GUIDE_STEPS.map((step, index) => (
              <li key={step.title}>
                <p className="font-medium">
                  {index + 1}. {step.title}
                </p>
                <p className="mt-1 leading-relaxed text-rsvd-text-muted">
                  {step.body}
                </p>
                {index === 2 ? (
                  <div className="mt-2 rounded-2xl border border-rsvd-border bg-rsvd-bg px-3 py-2.5">
                    <p className="text-xs text-rsvd-text-muted">
                      rsvd. 서비스 계정 이메일
                    </p>
                    {serviceAccountEmail ? (
                      <div className="mt-1 flex items-center gap-2">
                        <p className="min-w-0 flex-1 select-all break-all text-xs text-rsvd-text">
                          {serviceAccountEmail}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopy();
                          }}
                          className="inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-text transition hover:bg-rsvd-tint"
                        >
                          {copied ? "복사됨" : "복사"}
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-rsvd-text-muted">
                        서비스 계정이 아직 준비되지 않았습니다. 잠시 후 다시
                        확인해 주세요.
                      </p>
                    )}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>

          <ul className="mt-5 space-y-1.5 border-t border-rsvd-border pt-4 text-xs leading-relaxed text-rsvd-text-muted">
            {GOOGLE_CALENDAR_GUIDE_NOTES.map((note) => (
              <li key={note}>• {note}</li>
            ))}
          </ul>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
        >
          확인
        </button>
      </div>
    </div>
  );
}
