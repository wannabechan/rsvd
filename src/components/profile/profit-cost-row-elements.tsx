"use client";

import { UserAvatar } from "@/components/auth/user-avatar";
import { avatarToneForEmail, normalizeEmail } from "@/domain/auth";
import type { ProfitCostPaymentMethod } from "@/domain/profit-management";

export function ProfitCostPaymentMethodSymbol({
  method,
}: {
  method: ProfitCostPaymentMethod;
}) {
  const shared =
    "h-[0.875rem] w-[0.875rem] shrink-0 self-center text-rsvd-text-muted";
  if (method === "카드결제") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={shared}
        role="img"
        aria-label={method}
      >
        <rect x="1.75" y="3.5" width="12.5" height="9" rx="1.5" />
        <line x1="1.75" y1="6.75" x2="14.25" y2="6.75" />
      </svg>
    );
  }
  if (method === "현금결제") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={shared}
        role="img"
        aria-label={method}
      >
        <ellipse cx="8" cy="4.25" rx="4.75" ry="2.1" />
        <path d="M3.25 4.25v3.1c0 1.16 2.13 2.1 4.75 2.1s4.75-.94 4.75-2.1v-3.1" />
        <path d="M3.25 7.35v3.1c0 1.16 2.13 2.1 4.75 2.1s4.75-.94 4.75-2.1v-3.1" />
      </svg>
    );
  }
  if (method === "결제요청") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={shared}
        role="img"
        aria-label={method}
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4.75v4.1" />
        <circle cx="8" cy="11.1" r="0.55" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={shared}
      role="img"
      aria-label={method}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M6.4 6.2a1.7 1.7 0 0 1 3.25.65c0 1.05-1.65 1.35-1.65 2.3" />
      <circle cx="8" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Circular registrant mark ahead of the cost metadata line (no privilege ring). */
export function ProfitCostAuthorAvatar({
  email,
  nickname,
  avatarUrl,
}: {
  email: string;
  nickname: string;
  avatarUrl: string | null;
}) {
  const normalized = normalizeEmail(email);
  if (normalized.includes("@")) {
    return (
      <UserAvatar
        user={{
          email: normalized,
          avatarUrl,
          role: "member",
          ownerVerified: false,
        }}
        sizeClassName="h-5 w-5"
        textClassName="text-[0.625rem]"
      />
    );
  }
  const initial = (nickname.trim().charAt(0) || "?").toUpperCase();
  const tone = avatarToneForEmail(nickname.trim() || "member");
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.625rem] font-medium leading-none"
      style={{ backgroundColor: tone.background, color: tone.foreground }}
    >
      {initial}
    </span>
  );
}

/** Shared filled ▼ chevron for profit combo boxes. */
export function ProfitCostComboChevron() {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-[0.75em] w-[0.75em] shrink-0 items-center justify-center"
    >
      <svg
        viewBox="0 0 12 8"
        className="absolute h-[0.75em] w-[0.75em] text-rsvd-text-muted"
        aria-hidden="true"
      >
        <path fill="currentColor" d="M1.2 1.5h9.6L6 6.5 1.2 1.5z" />
      </svg>
    </span>
  );
}
