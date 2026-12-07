import type { AuthUser } from "@/domain/auth";

/**
 * Profile-page left header modes (symbol buttons).
 * Default selection on entry is `symbol` (reservation-chat dashboard).
 */
export const PROFILE_HEADER_MODES = [
  "symbol",
  "calendar",
  "setting",
  "lock",
  "manager",
  "admin",
  "cowork",
  "profit",
] as const;

export type ProfileHeaderMode = (typeof PROFILE_HEADER_MODES)[number];

export const DEFAULT_PROFILE_HEADER_MODE: ProfileHeaderMode = "symbol";

export const PROFILE_HEADER_MODE_LABEL: Record<ProfileHeaderMode, string> = {
  symbol: "예약챗",
  calendar: "캘린더",
  setting: "내 정보",
  lock: "사장님인증",
  manager: "사장님페이지",
  admin: "관리자페이지",
  cowork: "관리 스태프 매장",
  profit: "손익관리",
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

/**
 * 설정 하위 modes (first = info = 기존 프로필 설정 페이지).
 * Shown after tapping the setting symbol on the profile chrome.
 */
export const SETTING_PAGE_MODES = ["info", "bookmark"] as const;

export type SettingPageMode = (typeof SETTING_PAGE_MODES)[number];

export const DEFAULT_SETTING_PAGE_MODE: SettingPageMode = "info";

/**
 * Setting sub default on entry: 내 단골집이 1개 이상이면 하트(북마크),
 * 없으면 개인정보(info).
 */
export function defaultSettingPageModeForLikedCount(
  likedCount: number | null | undefined,
): SettingPageMode {
  return (likedCount ?? 0) >= 1 ? "bookmark" : DEFAULT_SETTING_PAGE_MODE;
}

export const SETTING_PAGE_MODE_LABEL: Record<SettingPageMode, string> = {
  info: "프로필 설정",
  bookmark: "북마크",
};

/** Modes with a destination today. */
export const OWNER_PAGE_MODES_IMPLEMENTED: ReadonlySet<OwnerPageMode> = new Set([
  "home",
  "edit",
  "open",
  "exception",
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
  user: Pick<
    AuthUser,
    | "role"
    | "canOwnerVerify"
    | "ownerVerified"
    | "hasStaffDesk"
    | "hasProfitManagement"
  >,
): ProfileHeaderMode[] {
  const base: ProfileHeaderMode[] = ["symbol", "calendar", "setting"];
  let modes: ProfileHeaderMode[];
  if (user.role === "admin") {
    modes = user.ownerVerified
      ? [...base, "manager", "admin"]
      : [...base, "admin"];
  } else if (user.ownerVerified) {
    modes = [...base, "manager"];
  } else if (user.canOwnerVerify) {
    modes = [...base, "lock"];
  } else {
    modes = [...base];
  }
  if (user.hasStaffDesk) {
    modes = [...modes, "cowork"];
  }
  if (user.hasProfitManagement) {
    modes = [...modes, "profit"];
  }
  return modes;
}

/** Profile chrome icons that already have a destination. */
export function isProfileModeImplemented(mode: ProfileHeaderMode): boolean {
  return mode !== "lock";
}
