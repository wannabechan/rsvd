"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { useChromeBodyNav } from "@/components/layout/chrome-body-nav-context";
import { PHONE_VERIFY_PROMPT_BODY, PHONE_VERIFY_PROMPT_TITLE, shouldShowPhoneVerifyPrompt } from "@/domain/phone-verify-prompt";
import {
  consumeFreshPhoneVerifyPrompt,
  markPhoneVerifyPromptShown,
  peekFreshPhoneVerifyPrompt,
  readPhoneVerifyPromptShownAt,
} from "@/lib/phone-verify-prompt-storage";
import { routes } from "@/lib/routes";

type PhoneVerifyPromptModalProps = {
  onConfirm: () => void;
};

/** Home notice: verify a phone so reservation SMS can be sent. */
export function PhoneVerifyPromptModal({ onConfirm }: PhoneVerifyPromptModalProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-verify-prompt-title"
    >
      <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        <p
          id="phone-verify-prompt-title"
          className="text-center text-sm font-medium text-rsvd-text"
        >
          {PHONE_VERIFY_PROMPT_TITLE}
        </p>
        <p className="mt-3 text-center text-sm text-rsvd-text-muted">
          {PHONE_VERIFY_PROMPT_BODY}
        </p>
        <button
          type="button"
          onClick={onConfirm}
          className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
        >
          확인
        </button>
      </div>
    </div>
  );
}

/** Home feed: prompt when the signed-in account has no verified phone. */
export function PhoneVerifyHomePrompt() {
  const router = useRouter();
  const { beginChromeBodyNav } = useChromeBodyNav();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      return;
    }
    // A verified phone ends the prompt; drop a leftover fresh-login flag.
    if (user.phone) {
      consumeFreshPhoneVerifyPrompt();
      return;
    }
    const freshLogin = peekFreshPhoneVerifyPrompt();
    if (
      !shouldShowPhoneVerifyPrompt({
        hasVerifiedPhone: false,
        freshLogin,
        lastShownAtMs: readPhoneVerifyPromptShownAt(user.email),
      })
    ) {
      return;
    }
    const email = user.email;
    const timer = window.setTimeout(() => {
      consumeFreshPhoneVerifyPrompt();
      markPhoneVerifyPromptShown(email);
      setOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user]);

  if (!open) {
    return null;
  }

  return (
    <PhoneVerifyPromptModal
      onConfirm={() => {
        setOpen(false);
        beginChromeBodyNav(routes.profileInfo);
        router.push(routes.profileInfo);
      }}
    />
  );
}
