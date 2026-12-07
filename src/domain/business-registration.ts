/**
 * 사업자등록증 (business registration) — fields checked against the NTS
 * 진위확인 API (사업자등록번호 + 대표자성명 + 개업일자).
 * Keep free of React/Next/DOM.
 */

export type BusinessRegistration = {
  /** 대표자성명 */
  representativeName: string;
  /** 개업일자 YYYYMMDD (사업자등록증 기재) */
  openDate: string;
  /** 사업자등록번호 10 digits, no '-' */
  registrationNumber: string;
};

export const BUSINESS_REGISTRATION_LABEL = "사업자등록증";

export const BUSINESS_REGISTRATION_NAME_PLACEHOLDER = "대표자 이름";
export const BUSINESS_REGISTRATION_OPEN_DATE_PLACEHOLDER = "개업일자 8자리";
export const BUSINESS_REGISTRATION_NUMBER_PLACEHOLDER =
  "사업자등록번호 '-' 없이";

export const BUSINESS_REGISTRATION_VERIFY_LABEL = "정보 확인";
export const BUSINESS_REGISTRATION_VERIFIED_LABEL = "확인 완료";

export const BUSINESS_REGISTRATION_INVALID_MESSAGE =
  "틀린 사업자등록 정보입니다.";
/** Same number already saved on another RSVD owner account. */
export const BUSINESS_REGISTRATION_IN_USE_MESSAGE =
  "이미 사용중인 사업자 정보입니다.";
export const BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE =
  "확인 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.";
export const BUSINESS_REGISTRATION_UNVERIFIED_MESSAGE =
  "사업자등록 정보 확인이 필요합니다.";

/** A verification proof stays usable for saving this long. */
export const BUSINESS_REGISTRATION_PROOF_TTL_SECONDS = 30 * 60;

export const BUSINESS_REGISTRATION_NAME_MAX = 40;
export const BUSINESS_REGISTRATION_OPEN_DATE_LENGTH = 8;
export const BUSINESS_REGISTRATION_NUMBER_LENGTH = 10;

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

export function normalizeBusinessRegistration(input: {
  representativeName?: unknown;
  openDate?: unknown;
  registrationNumber?: unknown;
}): BusinessRegistration {
  const name =
    typeof input.representativeName === "string"
      ? input.representativeName.trim().replace(/\s+/g, " ")
      : "";
  return {
    representativeName: name.slice(0, BUSINESS_REGISTRATION_NAME_MAX),
    openDate:
      typeof input.openDate === "string"
        ? digitsOnly(input.openDate).slice(0, BUSINESS_REGISTRATION_OPEN_DATE_LENGTH)
        : "",
    registrationNumber:
      typeof input.registrationNumber === "string"
        ? digitsOnly(input.registrationNumber).slice(
            0,
            BUSINESS_REGISTRATION_NUMBER_LENGTH,
          )
        : "",
  };
}

export function isBusinessRegistrationEmpty(
  value: BusinessRegistration,
): boolean {
  return (
    !value.representativeName && !value.openDate && !value.registrationNumber
  );
}

/** YYYYMMDD that is a real calendar date. */
export function isValidOpenDate(openDate: string): boolean {
  if (!/^\d{8}$/.test(openDate)) {
    return false;
  }
  const year = Number(openDate.slice(0, 4));
  const month = Number(openDate.slice(4, 6));
  const day = Number(openDate.slice(6, 8));
  if (year < 1900 || month < 1 || month > 12 || day < 1) {
    return false;
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= lastDay;
}

/** Shape check only — the NTS API decides whether the values are real. */
export function isBusinessRegistrationShapeValid(
  value: BusinessRegistration,
): boolean {
  return (
    value.representativeName.length >= 1 &&
    isValidOpenDate(value.openDate) &&
    /^\d{10}$/.test(value.registrationNumber)
  );
}

export function businessRegistrationEquals(
  a: BusinessRegistration,
  b: BusinessRegistration,
): boolean {
  return (
    a.representativeName === b.representativeName &&
    a.openDate === b.openDate &&
    a.registrationNumber === b.registrationNumber
  );
}

/**
 * Form state: the typed values plus whether they passed 진위확인.
 * `proof` is the server-signed token sent with 저장 (empty when the values are
 * exactly the already-verified, stored ones).
 */
export type BusinessRegistrationFormState = BusinessRegistration & {
  verified: boolean;
  proof: string;
};

export function emptyBusinessRegistrationForm(): BusinessRegistrationFormState {
  return {
    representativeName: "",
    openDate: "",
    registrationNumber: "",
    verified: false,
    proof: "",
  };
}

/** Stored values were verified when saved, so they open as 확인 완료. */
export function businessRegistrationFormFromStored(
  stored: BusinessRegistration | null | undefined,
): BusinessRegistrationFormState {
  if (!stored) {
    return emptyBusinessRegistrationForm();
  }
  return {
    ...normalizeBusinessRegistration(stored),
    verified: true,
    proof: "",
  };
}

/** Save-time check: empty → required message, filled but unchecked → verify. */
export function businessRegistrationSaveError(
  form: BusinessRegistrationFormState,
  requiredMessage: string,
): string | null {
  if (
    !form.representativeName.trim() ||
    !form.openDate.trim() ||
    !form.registrationNumber.trim()
  ) {
    return requiredMessage;
  }
  return form.verified ? null : BUSINESS_REGISTRATION_UNVERIFIED_MESSAGE;
}

/** Payload sent with the space save request. */
export function businessRegistrationPayload(
  form: BusinessRegistrationFormState,
): BusinessRegistration & { proof: string } {
  return {
    ...normalizeBusinessRegistration(form),
    proof: form.proof,
  };
}
