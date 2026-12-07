/**
 * Browser adapter for the 사업자등록증 진위확인 API.
 */

import {
  BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
  type BusinessRegistration,
} from "@/domain/business-registration";

export type BusinessRegistrationVerifyResult =
  | { ok: true; proof: string }
  | {
      ok: false;
      reason: "invalid" | "in-use" | "unavailable";
      error: string;
    };

export async function verifyBusinessRegistration(
  value: BusinessRegistration,
  options?: { adminEmail?: string },
): Promise<BusinessRegistrationVerifyResult> {
  try {
    const response = await fetch("/api/business-registration/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(
        options?.adminEmail
          ? { ...value, adminEmail: options.adminEmail }
          : value,
      ),
    });
    return (await response.json()) as BusinessRegistrationVerifyResult;
  } catch {
    return {
      ok: false,
      reason: "unavailable",
      error: BUSINESS_REGISTRATION_UNAVAILABLE_MESSAGE,
    };
  }
}
