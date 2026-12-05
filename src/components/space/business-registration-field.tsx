"use client";

import { useEffect, useState } from "react";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import { verifyBusinessRegistration } from "@/data/business-registration-client";
import {
  BUSINESS_REGISTRATION_INVALID_MESSAGE,
  BUSINESS_REGISTRATION_LABEL,
  BUSINESS_REGISTRATION_MESSAGE_DISMISS_MS,
  BUSINESS_REGISTRATION_NAME_MAX,
  BUSINESS_REGISTRATION_NAME_PLACEHOLDER,
  BUSINESS_REGISTRATION_NUMBER_LENGTH,
  BUSINESS_REGISTRATION_NUMBER_PLACEHOLDER,
  BUSINESS_REGISTRATION_OPEN_DATE_LENGTH,
  BUSINESS_REGISTRATION_OPEN_DATE_PLACEHOLDER,
  BUSINESS_REGISTRATION_VERIFIED_LABEL,
  BUSINESS_REGISTRATION_VERIFY_LABEL,
  digitsOnly,
  isBusinessRegistrationShapeValid,
  normalizeBusinessRegistration,
  type BusinessRegistrationFormState,
} from "@/domain/business-registration";

const INPUT_CLASS =
  "auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted";

type BusinessRegistrationFieldProps = {
  /** Anchor id so the save-time validation can scroll here. */
  id?: string;
  state: BusinessRegistrationFormState;
  onChange: (next: BusinessRegistrationFormState) => void;
  /** Save-time warning (required / not yet verified). */
  error?: string;
  /**
   * Target store account (adminEmail) for the cross-account duplicate check.
   * Defaults to the signed-in account on the server.
   */
  targetAdminEmail?: string;
  disabled?: boolean;
};

/**
 * 사업자등록증 (*필수): 대표자성명 + 개업일자 / 사업자등록번호 + 정보 확인.
 * Passing the NTS check turns the button into a disabled 확인 완료; editing
 * any value resets it. Verification is not persisted until the page is saved.
 */
export function BusinessRegistrationField({
  id,
  state,
  onChange,
  error,
  targetAdminEmail,
  disabled = false,
}: BusinessRegistrationFieldProps) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!message) {
      return;
    }
    const timer = window.setTimeout(
      () => setMessage(null),
      BUSINESS_REGISTRATION_MESSAGE_DISMISS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [message]);

  function edit(
    patch: Partial<
      Pick<
        BusinessRegistrationFormState,
        "representativeName" | "openDate" | "registrationNumber"
      >
    >,
  ) {
    if (disabled) {
      return;
    }
    setMessage(null);
    // Any change invalidates a previous check.
    onChange({ ...state, ...patch, verified: false, proof: "" });
  }

  async function handleVerify() {
    if (disabled || pending || state.verified) {
      return;
    }
    setMessage(null);
    const value = normalizeBusinessRegistration(state);
    if (!isBusinessRegistrationShapeValid(value)) {
      setMessage(BUSINESS_REGISTRATION_INVALID_MESSAGE);
      return;
    }
    setPending(true);
    const result = await verifyBusinessRegistration(value, {
      adminEmail: targetAdminEmail,
    });
    setPending(false);
    if (!result.ok) {
      setMessage(result.error || BUSINESS_REGISTRATION_INVALID_MESSAGE);
      return;
    }
    onChange({ ...state, ...value, verified: true, proof: result.proof });
  }

  const shownError = message ?? error ?? null;

  return (
    <div id={id}>
      <span className="mb-1.5 block text-sm font-medium text-rsvd-text">
        {BUSINESS_REGISTRATION_LABEL}{" "}
        <span className="text-xs font-normal text-rsvd-text-muted">*필수</span>
      </span>
      <div className="grid grid-cols-2 gap-2">
        <input
          value={state.representativeName}
          onChange={(event) =>
            edit({
              representativeName: event.target.value.slice(
                0,
                BUSINESS_REGISTRATION_NAME_MAX,
              ),
            })
          }
          placeholder={BUSINESS_REGISTRATION_NAME_PLACEHOLDER}
          aria-label="대표자성명"
          autoComplete="off"
          disabled={disabled}
          className={`${INPUT_CLASS} disabled:bg-rsvd-bg disabled:text-rsvd-disabled-text`}
        />
        <input
          value={state.openDate}
          onChange={(event) =>
            edit({
              openDate: digitsOnly(event.target.value).slice(
                0,
                BUSINESS_REGISTRATION_OPEN_DATE_LENGTH,
              ),
            })
          }
          placeholder={BUSINESS_REGISTRATION_OPEN_DATE_PLACEHOLDER}
          aria-label="개업일자"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          className={`${INPUT_CLASS} disabled:bg-rsvd-bg disabled:text-rsvd-disabled-text`}
        />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          value={state.registrationNumber}
          onChange={(event) =>
            edit({
              registrationNumber: digitsOnly(event.target.value).slice(
                0,
                BUSINESS_REGISTRATION_NUMBER_LENGTH,
              ),
            })
          }
          placeholder={BUSINESS_REGISTRATION_NUMBER_PLACEHOLDER}
          aria-label="사업자등록번호"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          className={`${INPUT_CLASS} min-w-0 flex-1 disabled:bg-rsvd-bg disabled:text-rsvd-disabled-text`}
        />
        <button
          type="button"
          disabled={disabled || pending || state.verified}
          aria-busy={pending}
          onClick={() => {
            void handleVerify();
          }}
          className={`inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
            pending
              ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
              : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          }`}
        >
          {pending ? (
            <ButtonSpinner />
          ) : state.verified ? (
            BUSINESS_REGISTRATION_VERIFIED_LABEL
          ) : (
            BUSINESS_REGISTRATION_VERIFY_LABEL
          )}
        </button>
      </div>
      {shownError ? (
        <p className="mt-1.5 text-sm text-rsvd-danger" role="alert">
          {shownError}
        </p>
      ) : null}
    </div>
  );
}
