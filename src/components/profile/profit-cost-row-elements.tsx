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
        <rect x="1.75" y="3.75" width="12.5" height="8.5" rx="1.25" />
        <g strokeWidth="1.05">
          <path d="M5.8 6.05 6.9 9.55 8 7.2 9.1 9.55 10.2 6.05" />
          <path d="M5.6 7.35H10.4" />
          <path d="M5.6 8.65H10.4" />
        </g>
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
