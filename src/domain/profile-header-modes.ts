import type { AuthUser } from "@/domain/auth";

/**
 * Profile-page left header modes (symbol buttons).
 * Default selection on entry is always `setting` (profile settings).
 */
export const PROFILE_HEADER_MODES = [
  "symbol",
  "calendar",
  "setting",
  "lock",
  "manager",
  "admin",
] as const;

export type ProfileHeaderMode = (typeof PROFILE_HEADER_MODES)[number];

export const DEFAULT_PROFILE_HEADER_MODE: ProfileHeaderMode = "setting";

export const PROFILE_HEADER_MODE_LABEL: Record<ProfileHeaderMode, string> = {
  symbol: "홈",
  calendar: "캘린더",
  setting: "프로필 설정",
  lock: "사장님인증",
  manager: "사장님페이지",
  admin: "관리자페이지",
};

/**
 * 사장님페이지 modes (first = home / manager symbol).
 * Shown after tapping manager on the profile chrome.
 */
export const OWNER_PAGE_MODES = ["home", "edit", "open", "exception"] as const;

export type OwnerPageMode = (typeof OWNER_PAGE_MODES)[number];

export const DEFAULT_OWNER_PAGE_MODE: OwnerPageMode = "home";

export const OWNER_PAGE_MODE_LABEL: Record<OwnerPageMode, string> = {
  home: "사장님홈",
  edit: "매장정보관리",
  open: "영업시간설정",
  exception: "예외영업시간설정",
};

/** Modes with a real page today (others stay visible but disabled). */
export const OWNER_PAGE_MODES_IMPLEMENTED: ReadonlySet<OwnerPageMode> = new Set([
  "home",
  "edit",
]);

export function isOwnerPageModeImplemented(mode: OwnerPageMode): boolean {
  return OWNER_PAGE_MODES_IMPLEMENTED.has(mode);
}

/**
 * Buttons shown on the profile header by privilege:
 * - all users → symbol, calendar, setting
 * - manager before owner verify → + lock
 * - manager after owner verify → + manager
 * - admin → + admin (and manager when also ownerVerified)
 */
export function profileHeaderModesForUser(
  user: Pick<AuthUser, "role" | "canOwnerVerify" | "ownerVerified">,
): ProfileHeaderMode[] {
  const base: ProfileHeaderMode[] = ["symbol", "calendar", "setting"];
  if (user.role === "admin") {
    return user.ownerVerified ? [...base, "manager", "admin"] : [...base, "admin"];
  }
  if (user.ownerVerified) {
    return [...base, "manager"];
  }
  if (user.canOwnerVerify) {
    return [...base, "lock"];
  }
  return base;
}

/** Profile chrome icons that are not yet wired to a destination. */
export function isProfileModeImplemented(mode: ProfileHeaderMode): boolean {
  return mode !== "symbol" && mode !== "calendar";
}
