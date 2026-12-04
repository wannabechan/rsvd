/**
 * 사업자등록증 verification (국세청 사업자등록정보 진위확인 API) and the
 * signed proof that lets the space save endpoints trust a prior check.
 *
 * Env: NTS_SERVICE_KEY — 공공데이터포털 서비스키 (decoded or encoded form).
 */

import { createHmac } from "node:crypto";
import { ADMIN_SPACE_REQUIRED_FIELD_MESSAGE } from "@/domain/admin-space";
import {
  BUSINESS_REGISTRATION_PROOF_TTL_SECONDS,
  BUSINESS_REGISTRATION_UNVERIFIED_MESSAGE,
  businessRegistrationEquals,
  isBusinessRegistrationShapeValid,
  normalizeBusinessRegistration,
  type BusinessRegistration,
} from "@/domain/business-registration";
import { normalizeEmail } from "@/domain/auth";
import { getAuthSecret } from "@/lib/auth-secret";
import { timingSafeStringEqual } from "@/lib/otp-core";

const NTS_VALIDATE_URL =
  "https://api.odcloud.kr/api/nts-businessman/v1/validate";
const NTS_TIMEOUT_MS = 8_000;
/** 상태조회 코드: 03 = 폐업자. */
const NTS_STATUS_CLOSED = "03";

export type BusinessRegistrationCheck =
  | { ok: true }
  | { ok: false; reason: "invalid" | "unavailable" };

type NtsValidateResponse = {
  status_code?: string;
  data?: Array<{
    valid?: string;
    valid_msg?: string;
    status?: { b_stt_cd?: string } | null;
  }>;
};

function readServiceKey(): string | null {
  const raw = process.env.NTS_SERVICE_KEY?.trim();
  if (!raw) {
    return null;
  }
  // The portal shows an encoded and a decoded key; accept either.
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Ask the NTS whether number + 대표자성명 + 개업일자 match (and is not closed). */
export async function checkBusinessRegistrationWithNts(
  value: BusinessRegistration,
): Promise<BusinessRegistrationCheck> {
  if (!isBusinessRegistrationShapeValid(value)) {
    return { ok: false, reason: "invalid" };
  }
  const serviceKey = readServiceKey();
  if (!serviceKey) {
    console.error("NTS_SERVICE_KEY is not configured");
    return { ok: false, reason: "unavailable" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NTS_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${NTS_VALIDATE_URL}?serviceKey=${encodeURIComponent(serviceKey)}&returnType=JSON`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The NTS spec requires the optional keys to be present as empty
        // strings — omitting them makes valid details fail the match.
        body: JSON.stringify({
          businesses: [
            {
              b_no: value.registrationNumber,
              start_dt: value.openDate,
              p_nm: value.representativeName,
              p_nm2: "",
              b_nm: "",
              corp_no: "",
              b_sector: "",
              b_type: "",
              b_adr: "",
            },
          ],
        }),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    // 4xx from malformed input is "invalid"; auth/quota/server trouble is not.
    if (response.status === 400 || response.status === 411) {
      console.error("NTS validate rejected input", response.status);
      return { ok: false, reason: "invalid" };
    }
    if (!response.ok) {
      console.error("NTS validate failed", response.status);
      return { ok: false, reason: "unavailable" };
    }
    const body = (await response.json()) as NtsValidateResponse;
    const row = body.data?.[0];
    if (body.status_code !== "OK" || !row) {
      console.error("NTS validate unexpected response", body.status_code);
      return { ok: false, reason: "unavailable" };
    }
    if (row.valid !== "01") {
      // No personal data in the log — only the NTS verdict.
      console.error("NTS validate mismatch", row.valid, row.valid_msg ?? "");
      return { ok: false, reason: "invalid" };
    }
    if (row.status?.b_stt_cd === NTS_STATUS_CLOSED) {
      return { ok: false, reason: "invalid" };
    }
    return { ok: true };
  } catch (error) {
    console.error("NTS validate request error", error);
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

function proofSignature(
  email: string,
  value: BusinessRegistration,
  expiresAtSeconds: number,
): string {
  const body = [
    normalizeEmail(email),
    value.registrationNumber,
    value.representativeName,
    value.openDate,
    String(expiresAtSeconds),
  ].join("|");
  return createHmac("sha256", getAuthSecret())
    .update(`business-registration:${body}`)
    .digest("base64url");
}

/** Proof bound to the verifying account and the exact checked values. */
export function signBusinessRegistrationProof(
  email: string,
  value: BusinessRegistration,
  nowMs = Date.now(),
): string {
  const expiresAt =
    Math.floor(nowMs / 1000) + BUSINESS_REGISTRATION_PROOF_TTL_SECONDS;
  return `${expiresAt}.${proofSignature(email, value, expiresAt)}`;
}

export function isBusinessRegistrationProofValid(
  email: string,
  value: BusinessRegistration,
  proof: string,
  nowMs = Date.now(),
): boolean {
  const [expiresRaw, signature] = proof.split(".");
  const expiresAt = Number(expiresRaw);
  if (!signature || !Number.isFinite(expiresAt)) {
    return false;
  }
  if (expiresAt * 1000 < nowMs) {
    return false;
  }
  return timingSafeStringEqual(
    signature,
    proofSignature(email, value, expiresAt),
  );
}

/** Space save routes: read `businessRegistration` off the request body. */
export function resolveSpaceBusinessRegistration(
  body: { businessRegistration?: unknown },
  stored: BusinessRegistration | null | undefined,
  actorEmail: string,
): BusinessRegistrationSaveResult {
  return resolveBusinessRegistrationForSave({
    submitted: body.businessRegistration,
    stored,
    actorEmail,
    requiredMessage: ADMIN_SPACE_REQUIRED_FIELD_MESSAGE,
    unverifiedMessage: BUSINESS_REGISTRATION_UNVERIFIED_MESSAGE,
  });
}

export type BusinessRegistrationSaveResult =
  | { ok: true; value: BusinessRegistration }
  | { ok: false; error: string };

/**
 * Decide what business registration a space save may persist.
 * - Values equal to the stored (already verified) ones pass as-is.
 * - Anything new/changed needs a valid proof from this account.
 */
export function resolveBusinessRegistrationForSave(input: {
  submitted: unknown;
  stored: BusinessRegistration | null | undefined;
  actorEmail: string;
  requiredMessage: string;
  unverifiedMessage: string;
}): BusinessRegistrationSaveResult {
  const raw =
    input.submitted && typeof input.submitted === "object"
      ? (input.submitted as Record<string, unknown>)
      : {};
  const value = normalizeBusinessRegistration(raw);
  if (
    !value.representativeName ||
    !value.openDate ||
    !value.registrationNumber
  ) {
    return { ok: false, error: input.requiredMessage };
  }

  const stored = input.stored
    ? normalizeBusinessRegistration(input.stored)
    : null;
  if (stored && businessRegistrationEquals(stored, value)) {
    return { ok: true, value };
  }

  const proof = typeof raw.proof === "string" ? raw.proof : "";
  if (
    !proof ||
    !isBusinessRegistrationProofValid(input.actorEmail, value, proof)
  ) {
    return { ok: false, error: input.unverifiedMessage };
  }
  return { ok: true, value };
}
