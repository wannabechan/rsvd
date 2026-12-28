"use client";

import { useLayoutEffect, useRef } from "react";
import {
  formatProfitCostStamp,
  type ProfitCostPaymentMethod,
  type ProfitCostRequiredField,
  type ProfitCostTaxType,
} from "@/domain/profit-management";

export type NameMatchModalState = {
  currentName: string;
  matchedName: string;
  paymentCompleted: boolean;
};

export type CreateSubmitBusy = "register" | null;

/** Matches cart (2rem) + gap-2 (0.5rem) + 결제완료 label≈2.5rem + gap-1.5 + toggle (2.75rem). */
export const PROFIT_COST_LIST_TRAILING_WIDTH_CLASS = "w-[8.125rem]";

/** Match iOS 16px inputs; keep button/combo the same box as text fields. */
export const INPUT_CLASS_BASE =
  "auth-input box-border w-full rounded-xl border border-rsvd-border px-3.5 py-2.5 text-[16px] leading-normal text-rsvd-text";

export function fieldInputClass(
  editing: boolean,
  options?: { placeholderDanger?: boolean },
): string {
  const placeholderClass = options?.placeholderDanger
    ? "placeholder:text-rsvd-danger"
    : "placeholder:text-rsvd-text-muted";
  return `${INPUT_CLASS_BASE} ${placeholderClass} ${
    editing ? "bg-rsvd-bg" : "bg-rsvd-surface"
  }`;
}

export function emptyRequiredHints(): Record<ProfitCostRequiredField, boolean> {
  return {
    name: false,
    amount: false,
    taxType: false,
    paymentMethod: false,
    account: false,
    appliedPeriod: false,
  };
}

export function requiredHintsFromMissing(
  missing: readonly ProfitCostRequiredField[],
): Record<ProfitCostRequiredField, boolean> {
  const next = emptyRequiredHints();
  for (const field of missing) {
    next[field] = true;
  }
  return next;
}

export const CANCEL_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg";

export const CONFIRM_BTN_CLASS =
  "inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong";

const NAME_MATCH_UNIFY_LABEL_BASE_PX = 14;
const NAME_MATCH_UNIFY_LABEL_MIN_PX = 11;
const NAME_MATCH_UNIFY_LABEL_STEP_PX = 0.5;

/** Shrink label font just enough to fit one line inside the button. */
export function FittingNameMatchUnifyLabel({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    let size = NAME_MATCH_UNIFY_LABEL_BASE_PX;
    el.style.fontSize = `${size}px`;
    while (
      size > NAME_MATCH_UNIFY_LABEL_MIN_PX &&
      el.scrollWidth > el.clientWidth + 0.5
    ) {
      size -= NAME_MATCH_UNIFY_LABEL_STEP_PX;
      el.style.fontSize = `${size}px`;
    }
  }, [text]);

  return (
    <span
      ref={ref}
      className="block w-full overflow-hidden whitespace-nowrap text-center leading-none"
      style={{ fontSize: `${NAME_MATCH_UNIFY_LABEL_BASE_PX}px` }}
    >
      {text}
    </span>
  );
}

/** Same plus glyph/size as owner-home thumbnail +. */
export function ProfitCostAddIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[2.375rem] w-[2.375rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
    >
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

export function ProfitCostCartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 5h1.6l1.4 11h11.2l1.6-8H7" />
      <circle cx="9.5" cy="19" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="19" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export type DraftState = {
  editingId: string | null;
  stampedAt: string;
  storeName: string;
  authorNickname: string;
  /** Creator email; empty on a new draft. */
  authorEmail: string;
  name: string;
  amount: string;
  taxType: ProfitCostTaxType | "";
  paymentMethod: ProfitCostPaymentMethod | "";
  account: string;
  appliedPeriod: string;
  businessRegistrationNumber: string;
  purchaseLink: string;
  purchaseOption: string;
  paymentCompleted: boolean;
};

export function emptyDraft(
  storeName: string,
  authorNickname: string,
  now = new Date(),
): DraftState {
  return {
    editingId: null,
    stampedAt: formatProfitCostStamp(now),
    storeName,
    authorNickname: authorNickname.trim() || "회원",
    authorEmail: "",
    name: "",
    amount: "",
    taxType: "",
    paymentMethod: "",
    account: "",
    appliedPeriod: "",
    businessRegistrationNumber: "",
    purchaseLink: "",
    purchaseOption: "",
    paymentCompleted: false,
  };
}
