"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { CandidateInviteQr } from "@/components/space/candidate-invite-qr";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  CANDIDATE_INVITE_ADMIN_REQUEST_LABEL,
  CANDIDATE_INVITE_QR_BODY,
} from "@/domain/candidate-invite-qr";
import {
  SPACE_CANDIDATE_ALREADY_REGISTERED_DISMISS_MS,
  SPACE_CANDIDATE_ALREADY_REGISTERED_MESSAGE,
  SPACE_CANDIDATE_CHANNELS,
  SPACE_CANDIDATE_REQUEST_TITLE,
  normalizeCandidateHandle,
  spaceCandidateInviteMessage,
  spaceCandidateRepeatInviteMessage,
  type SpaceCandidateChannel,
} from "@/domain/admin-space-candidate";
import { useLockShellScroll } from "@/lib/use-lock-shell-scroll";
import { useVisualViewportOverlay } from "@/lib/use-visual-viewport-overlay";

const PRIMARY_BUSY =
  "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand";
const PRIMARY_IDLE =
  "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text";

type SpaceCandidateRequestModalProps = {
  onClose: () => void;
};

type Step = "qr" | "form" | "confirm" | "already-registered";

export function SpaceCandidateRequestModal({
  onClose,
}: SpaceCandidateRequestModalProps) {
  const { user } = useAuth();
  const nickname = user?.nickname?.trim() || "회원";
  useLockShellScroll();
  const overlayRef = useVisualViewportOverlay<HTMLDivElement>();
  const onCloseRef = useRef(onClose);
  const [step, setStep] = useState<Step>("qr");
  const [channel] = useState<SpaceCandidateChannel>(SPACE_CANDIDATE_CHANNELS[0]);
  const [handle, setHandle] = useState("");
  const [isRepeat, setIsRepeat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (step !== "already-registered") {
      return;
    }
    const timer = window.setTimeout(() => {
      onCloseRef.current();
    }, SPACE_CANDIDATE_ALREADY_REGISTERED_DISMISS_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [step]);

  async function handleFormSave() {
    setError(null);
    // "@shop" and "shop" are the same account; store/display the name only.
    const normalizedHandle = normalizeCandidateHandle(handle);
    if (!normalizedHandle) {
      setError("아이디를 입력해 주세요.");
      return;
    }
    setChecking(true);
    try {
      const params = new URLSearchParams({
        channel,
        handle: normalizedHandle,
      });
      const response = await fetch(`/api/space-candidates?${params}`, {
        method: "GET",
        credentials: "same-origin",
      });
      const data = (await response.json()) as {
        ok: boolean;
        exists?: boolean;
        alreadyRegistered?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "조회에 실패했습니다.");
        setChecking(false);
        return;
      }
      if (data.alreadyRegistered) {
        setStep("already-registered");
        setChecking(false);
        return;
      }
      setIsRepeat(Boolean(data.exists));
      setStep("confirm");
      setChecking(false);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setChecking(false);
    }
  }

  async function handleConfirm() {
    setError(null);
    setSaving(true);
    try {
      const response = await fetch("/api/space-candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          channel,
          handle: normalizeCandidateHandle(handle),
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        alreadyRegistered?: boolean;
        error?: string;
      };
      if (data.alreadyRegistered) {
        setStep("already-registered");
        setSaving(false);
        return;
      }
      if (!response.ok || !data.ok) {
        setError(data.error ?? "등록 요청 저장에 실패했습니다.");
        setSaving(false);
        return;
      }
      onClose();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSaving(false);
    }
  }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="space-candidate-request-title"
      onClick={(event) => {
        // QR step only: tapping outside dismisses (form steps keep typed input safe).
        if (step === "qr" && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        {step === "qr" ? (
          <>
            <h2
              id="space-candidate-request-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {SPACE_CANDIDATE_REQUEST_TITLE}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-rsvd-text">
              {CANDIDATE_INVITE_QR_BODY}
            </p>
            <CandidateInviteQr onExpired={onClose} />
            <hr className="mt-5 border-rsvd-border" />
            <div className="mt-[15px] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("form");
                }}
                className="px-0 text-left text-xs font-normal text-rsvd-text-muted"
              >
                {CANDIDATE_INVITE_ADMIN_REQUEST_LABEL}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="px-0 text-right text-2xl font-normal leading-none text-rsvd-text-muted"
              >
                ×
              </button>
            </div>
          </>
        ) : step === "already-registered" ? (
          <>
            <h2
              id="space-candidate-request-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {SPACE_CANDIDATE_REQUEST_TITLE}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-rsvd-text">
              {SPACE_CANDIDATE_ALREADY_REGISTERED_MESSAGE}
            </p>
            <div className="mt-5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
              >
                확인
              </button>
            </div>
          </>
        ) : step === "form" ? (
          <>
            <h2
              id="space-candidate-request-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {SPACE_CANDIDATE_REQUEST_TITLE}
            </h2>

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
                  채널
                </span>
                <input
                  value={channel}
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm text-rsvd-text"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
                  아이디
                </span>
                <input
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                  placeholder="@account"
                  className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
                />
              </label>

              {error ? (
                <p className="text-sm text-rsvd-danger" role="alert">
                  {error}
                </p>
              ) : null}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={checking}
                onClick={onClose}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={checking || !normalizeCandidateHandle(handle)}
                aria-busy={checking}
                onClick={() => {
                  void handleFormSave();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  checking ? PRIMARY_BUSY : PRIMARY_IDLE
                }`}
              >
                {checking ? <ButtonSpinner /> : "등록 요청"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2
              id="space-candidate-request-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {SPACE_CANDIDATE_REQUEST_TITLE}
            </h2>

            <div className="mt-4 rounded-2xl border border-rsvd-border bg-rsvd-bg px-4 py-3 text-sm text-rsvd-text">
              <p>
                <span className="text-rsvd-text-muted">채널</span>{" "}
                <span className="font-medium">{channel}</span>
              </p>
              <p className="mt-1.5">
                <span className="text-rsvd-text-muted">아이디</span>{" "}
                <span className="font-medium">
                  {normalizeCandidateHandle(handle)}
                </span>
              </p>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-rsvd-text-muted">
              {isRepeat
                ? spaceCandidateRepeatInviteMessage(nickname)
                : spaceCandidateInviteMessage(nickname)}
            </p>

            {error ? (
              <p className="mt-3 text-sm text-rsvd-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setStep("form");
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                돌아가기
              </button>
              <button
                type="button"
                disabled={saving}
                aria-busy={saving}
                onClick={() => {
                  void handleConfirm();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  saving ? PRIMARY_BUSY : PRIMARY_IDLE
                }`}
              >
                {saving ? <ButtonSpinner /> : "확인"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
