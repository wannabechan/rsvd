/**
 * Browser auth adapter. Codes and passwords go through server APIs.
 * Auth identity is the signed HttpOnly `rsvd_session` cookie; localStorage
 * caches the AuthUser for fast UI paint only.
 */

import {
  defaultNickname,
  isValidEmail,
  isValidPassword,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
  userIdFromEmail,
  type AuthUser,
} from "@/domain/auth";
import { normalizeInterestRegions } from "@/domain/interest-region";

const SESSION_KEY = "rsvd:auth-session";

type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

function normalizeSessionUser(value: unknown): AuthUser | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const raw = value as Partial<AuthUser> & { email?: string; id?: string };
  if (!raw.email || typeof raw.email !== "string") {
    return null;
  }
  const email = normalizeEmail(raw.email);
  const phoneRaw =
    typeof raw.phone === "string" && raw.phone.trim()
      ? normalizePhone(raw.phone)
      : null;
  return {
    id: typeof raw.id === "string" ? raw.id : userIdFromEmail(email),
    email,
    nickname:
      typeof raw.nickname === "string" && raw.nickname.trim()
        ? raw.nickname.trim()
        : defaultNickname(email),
    phone: phoneRaw && isValidPhone(phoneRaw) ? phoneRaw : null,
    interestRegions: normalizeInterestRegions(raw.interestRegions),
    ownerVerified: Boolean(raw.ownerVerified),
    autoLikeNewStores: raw.autoLikeNewStores !== false,
    canOwnerVerify: Boolean(raw.canOwnerVerify) || Boolean(raw.ownerVerified),
    hasStaffDesk: Boolean(raw.hasStaffDesk),
    hasActiveStaffDesk: Boolean(raw.hasActiveStaffDesk),
    hasProfitManagement: Boolean(raw.hasProfitManagement),
    avatarUrl: typeof raw.avatarUrl === "string" ? raw.avatarUrl : null,
    role: raw.role === "admin" ? "admin" : "member",
  };
}

export function readStoredSession(): AuthUser | null {
  return normalizeSessionUser(readJson<unknown>(SESSION_KEY, null));
}

export function writeStoredSession(user: AuthUser | null) {
  if (typeof window === "undefined") {
    return;
  }
  if (!user) {
    window.localStorage.removeItem(SESSION_KEY);
    return;
  }
  writeJson(SESSION_KEY, normalizeSessionUser(user));
}

/** Validate HttpOnly session cookie and return current AuthUser. */
export async function fetchServerSession(): Promise<
  { ok: true; user: AuthUser } | { ok: false; error: string }
> {
  try {
    const response = await fetch("/api/auth/session", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = (await response.json()) as ApiResult<{ user: AuthUser }>;
    if (!data.ok) {
      return data;
    }
    const user = normalizeSessionUser(data.user);
    if (!user) {
      return { ok: false, error: "세션 응답이 올바르지 않습니다." };
    }
    writeStoredSession(user);
    return { ok: true, user };
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}

/** Clear signed session cookie on the server. */
export async function clearServerSession(): Promise<void> {
  try {
    await fetch("/api/auth/session", {
      method: "DELETE",
      credentials: "same-origin",
    });
  } catch {
    // Best-effort; local cache is cleared by caller.
  }
}

async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as ApiResult<T>;
    if (!response.ok && !("error" in data)) {
      return { ok: false, error: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." };
    }
    return data;
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}

export async function requestLoginCode(
  email: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidEmail(email)) {
    return { ok: false, error: "올바른 이메일을 입력해 주세요." };
  }
  return postJson("/api/auth/request-code", { email });
}

export async function loginWithCode(
  email: string,
  code: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>("/api/auth/verify-code", {
    email,
    code,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "로그인 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function checkPasswordLogin(
  email: string,
): Promise<{ ok: true; hasPassword: boolean } | { ok: false; error: string }> {
  if (!isValidEmail(email)) {
    return { ok: false, error: "올바른 이메일을 입력해 주세요." };
  }
  return postJson<{ hasPassword: boolean }>("/api/auth/password-status", {
    email: normalizeEmail(email),
  });
}

export async function setupPasswordLogin(
  email: string,
  code: string,
  password: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  if (!isValidPassword(password)) {
    return { ok: false, error: "비밀번호는 6자 이상이어야 합니다." };
  }

  const result = await postJson<{ user: AuthUser }>("/api/auth/setup-password", {
    email,
    code,
    password,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "로그인 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function loginWithPassword(
  email: string,
  password: string,
): Promise<
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; code?: string }
> {
  if (!isValidEmail(email)) {
    return { ok: false, error: "올바른 이메일을 입력해 주세요." };
  }
  if (!isValidPassword(password)) {
    return { ok: false, error: "비밀번호는 6자 이상이어야 합니다." };
  }

  const result = await postJson<{ user: AuthUser }>("/api/auth/login-password", {
    email: normalizeEmail(email),
    password,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "로그인 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function fetchProfile(
  _email?: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  try {
    const response = await fetch("/api/profile", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = (await response.json()) as ApiResult<{ user: AuthUser }>;
    if (!data.ok) {
      return data;
    }
    const user = normalizeSessionUser(data.user);
    if (!user) {
      return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
    }
    writeStoredSession(user);
    return { ok: true, user };
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}

export async function saveNickname(
  _email: string,
  nickname: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>("/api/profile", {
    nickname,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function saveInterestRegions(
  _email: string,
  interestRegions: string[],
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>(
    "/api/profile/interest-regions",
    {
      interestRegions: normalizeInterestRegions(interestRegions),
    },
  );
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function saveAutoLikeNewStores(
  enabled: boolean,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>(
    "/api/profile/auto-like-new-stores",
    { enabled },
  );
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function verifyOwnerCode(
  _email: string,
  code: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>("/api/profile/owner-verify", {
    code,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function requestPhoneCode(
  _email: string,
  phone: string,
): Promise<{ ok: true; debugCode?: string } | { ok: false; error: string }> {
  if (!isValidPhone(phone)) {
    return { ok: false, error: "올바른 휴대폰 번호를 입력해 주세요." };
  }
  return postJson<{ debugCode?: string }>("/api/profile/phone/request-code", {
    phone: normalizePhone(phone),
  });
}

export async function verifyPhoneCode(
  _email: string,
  phone: string,
  code: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const result = await postJson<{ user: AuthUser }>("/api/profile/phone/verify", {
    phone: normalizePhone(phone),
    code,
  });
  if (!result.ok) {
    return result;
  }
  const user = normalizeSessionUser(result.user);
  if (!user) {
    return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
  }
  writeStoredSession(user);
  return { ok: true, user };
}

export async function clearPhone(
  _email?: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  try {
    const response = await fetch("/api/profile/phone", {
      method: "DELETE",
      credentials: "same-origin",
    });
    const data = (await response.json()) as ApiResult<{ user: AuthUser }>;
    if (!data.ok) {
      return data;
    }
    const user = normalizeSessionUser(data.user);
    if (!user) {
      return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
    }
    writeStoredSession(user);
    return { ok: true, user };
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}

export async function uploadAvatar(
  _email: string,
  webpBlob: Blob,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  try {
    const form = new FormData();
    form.set("avatar", webpBlob, "avatar.webp");
    const response = await fetch("/api/profile/avatar", {
      method: "POST",
      credentials: "same-origin",
      body: form,
    });
    const data = (await response.json()) as ApiResult<{ user: AuthUser }>;
    if (!data.ok) {
      return data;
    }
    const user = normalizeSessionUser(data.user);
    if (!user) {
      return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
    }
    writeStoredSession(user);
    return { ok: true, user };
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}

export async function removeAvatar(
  _email?: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  try {
    const response = await fetch("/api/profile/avatar", {
      method: "DELETE",
      credentials: "same-origin",
    });
    const data = (await response.json()) as ApiResult<{ user: AuthUser }>;
    if (!data.ok) {
      return data;
    }
    const user = normalizeSessionUser(data.user);
    if (!user) {
      return { ok: false, error: "프로필 응답이 올바르지 않습니다." };
    }
    writeStoredSession(user);
    return { ok: true, user };
  } catch {
    return { ok: false, error: "네트워크 오류가 발생했습니다." };
  }
}
