import type {
  OwnerPageMode,
  SettingPageMode,
} from "@/domain/profile-header-modes";

/**
 * Canonical in-app paths. Use these for navigation and future deep links
 * (Universal Links / App Links) so web and native stay aligned.
 */
export const routes = {
  home: "/",
  spaceList: "/space",
  spaceDetail: (spaceId: string) => `/space/${spaceId}`,
  calendar: "/calendar",
  login: "/login",
  /** 설정 → 1번째 하위(info): 프로필 설정 페이지. */
  profile: "/profile",
  profileInfo: "/profile",
  /** 설정 → 2번째 하위(bookmark). */
  profileBookmark: "/profile/bookmark",
  profileSymbol: "/profile/symbol",
  profileCalendar: "/profile/calendar",
  /** Owner day reservations modal: `/profile/calendar?day=YYYY-MM-DD`. */
  profileCalendarDay: (dateKey: string) =>
    `/profile/calendar?day=${encodeURIComponent(dateKey)}`,
  /** Profile entry that opens 사장님인증 (lock) the same as tapping the lock mode. */
  profileOwnerVerify: "/profile/symbol?ownerVerify=1",
  /** Owner (사장님) mobile pages — default lands on 사장님홈. */
  owner: "/owner",
  ownerEdit: "/owner/edit",
  ownerHours: "/owner/hours",
  ownerExceptions: "/owner/exceptions",
  ownerExceptionNew: "/owner/exceptions/new",
  ownerExceptionEdit: (exceptionId: string) =>
    `/owner/exceptions/${exceptionId}`,
  admin: "/admin",
  adminSettings: "/admin",
  adminSpaces: "/admin/spaces",
  adminSpaceNew: "/admin/spaces/new",
  adminSpaceCandidates: "/admin/space-candidates",
  adminUsers: "/admin/users",
  adminSpaceEdit: (spaceId: string) => `/admin/spaces/${spaceId}/edit`,
  adminSpaceHours: (spaceId: string) => `/admin/spaces/${spaceId}/hours`,
  adminSpaceExceptions: (spaceId: string) =>
    `/admin/spaces/${spaceId}/exceptions`,
  adminSpaceExceptionNew: (spaceId: string) =>
    `/admin/spaces/${spaceId}/exceptions/new`,
  adminSpaceExceptionEdit: (spaceId: string, exceptionId: string) =>
    `/admin/spaces/${spaceId}/exceptions/${exceptionId}`,
} as const;

export function isAdminPath(pathname: string): boolean {
  return pathname === routes.admin || pathname.startsWith(`${routes.admin}/`);
}

export function isOwnerPath(pathname: string): boolean {
  return pathname === routes.owner || pathname.startsWith(`${routes.owner}/`);
}

export function isProfilePath(pathname: string): boolean {
  return pathname === routes.profile || pathname.startsWith(`${routes.profile}/`);
}

export function ownerPathForMode(mode: OwnerPageMode): string {
  if (mode === "edit") {
    return routes.ownerEdit;
  }
  if (mode === "open") {
    return routes.ownerHours;
  }
  if (mode === "exception") {
    return routes.ownerExceptions;
  }
  return routes.owner;
}

export function settingPathForMode(mode: SettingPageMode): string {
  return mode === "bookmark" ? routes.profileBookmark : routes.profileInfo;
}

export function settingModeForPath(pathname: string): SettingPageMode | null {
  if (pathname === routes.profileBookmark) {
    return "bookmark";
  }
  if (pathname === routes.profileInfo) {
    return "info";
  }
  return null;
}

export function ownerModeForPath(pathname: string): OwnerPageMode | null {
  if (pathname === routes.ownerEdit) {
    return "edit";
  }
  if (pathname === routes.ownerHours) {
    return "open";
  }
  if (
    pathname === routes.ownerExceptions ||
    pathname.startsWith(`${routes.ownerExceptions}/`)
  ) {
    return "exception";
  }
  if (pathname === routes.owner) {
    return "home";
  }
  return null;
}

export function isSpaceDetailPath(pathname: string, spaceId: string): boolean {
  return pathname === routes.spaceDetail(spaceId);
}

/** True for `/space/:id` (not the list `/space`). */
export function isSpaceDetailPathname(pathname: string): boolean {
  if (!pathname.startsWith(`${routes.spaceList}/`)) {
    return false;
  }
  const rest = pathname.slice(routes.spaceList.length + 1);
  return rest.length > 0 && !rest.includes("/");
}
