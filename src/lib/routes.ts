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
  /** Public store list (formerly `/space`). */
  spaceList: "/home",
  spaceDetail: (spaceId: string) => `/space/${spaceId}`,
  calendar: "/calendar",
  login: "/login",
  /**
   * 사장님이 단골집 등록 QR을 촬영하면 열리는 landing.
   * Short `/i/` path keeps the encoded URL in QR version 2 (with 8-char tokens).
   * Legacy `/invite/:token` permanently redirects here.
   */
  candidateInvite: (token: string) => `/i/${encodeURIComponent(token)}`,
  /** 내 정보 (프로필 수정 + 내 단골집). */
  profile: "/profile",
  profileInfo: "/profile",
  /** @deprecated Merged into `profile`; kept for redirects / revalidatePath. */
  profileBookmark: "/profile/bookmark",
  /** Reservation-chat dashboard (header mode id remains `symbol`). */
  profileSymbol: "/profile/chat",
  profileCalendar: "/profile/calendar",
  /** Profile entry that opens 사장님인증 (lock) the same as tapping the lock mode. */
  profileOwnerVerify: "/profile/chat?ownerVerify=1",
  /** Owner (사장님) mobile pages — default lands on 사장님홈. */
  owner: "/owner",
  ownerEdit: "/owner/edit",
  /** New store creation form (complete-info entry). */
  ownerNewSpace: "/owner/spaces/new",
  ownerHours: "/owner/hours",
  ownerExceptions: "/owner/exceptions",
  ownerExceptionNew: "/owner/exceptions/new",
  ownerExceptionEdit: (exceptionId: string) =>
    `/owner/exceptions/${exceptionId}`,
  /** Owner: invite / manage store staff (comanager). */
  ownerComanager: "/owner/comanager",
  /** Staff desk: pending/active store memberships. */
  profileStaff: "/profile/staff",
  /** Profit / 손익관리 desk (owner or active staff of enabled stores). */
  profileProfit: "/profile/profit",
  /** Simple P&L under the profit desk (비용 관리 is always the desk entry). */
  profileProfitPl: "/profile/profit/pl",
  /** Tax invoice / 증빙 자료 확인 under the profit desk. */
  profileProfitTaxInvoice: "/profile/profit/tax-invoice",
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

/** Canonical `/i/:token` or legacy `/invite/:token` (redirect target). */
export function isCandidateInvitePath(pathname: string): boolean {
  return (
    pathname.startsWith(`${routes.candidateInvite("")}`) ||
    pathname.startsWith("/invite/")
  );
}

/**
 * Header back target inside 사장님 pages.
 * Exception form → exception list; other owner subpages → 매장 홈.
 * 매장 홈 itself has no in-owner back (header X leaves the profile).
 */
export function ownerSubBackPath(pathname: string): string | null {
  if (!isOwnerPath(pathname) || pathname === routes.owner) {
    return null;
  }
  if (pathname.startsWith(`${routes.ownerExceptions}/`)) {
    return routes.ownerExceptions;
  }
  return routes.owner;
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

function withOptionalSpaceId(basePath: string, spaceId?: string | null): string {
  const trimmed = typeof spaceId === "string" ? spaceId.trim() : "";
  if (!trimmed) {
    return basePath;
  }
  return `${basePath}?spaceId=${encodeURIComponent(trimmed)}`;
}

export function profileProfitForSpace(spaceId?: string | null): string {
  return withOptionalSpaceId(routes.profileProfit, spaceId);
}

export function profileProfitPlForSpace(spaceId?: string | null): string {
  return withOptionalSpaceId(routes.profileProfitPl, spaceId);
}

export function profileProfitTaxInvoiceForSpace(
  spaceId?: string | null,
): string {
  return withOptionalSpaceId(routes.profileProfitTaxInvoice, spaceId);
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

/** Owner subpage URL, pinned to one of the owner's stores. */
export function ownerPathForSpace(pathname: string, spaceId: string): string {
  const id = spaceId.trim();
  return id ? `${pathname}?spaceId=${encodeURIComponent(id)}` : pathname;
}

export function ownerEditForSpace(spaceId: string): string {
  return ownerPathForSpace(routes.ownerEdit, spaceId);
}

export function ownerHoursForSpace(spaceId: string): string {
  return ownerPathForSpace(routes.ownerHours, spaceId);
}

export function ownerExceptionsForSpace(spaceId: string): string {
  return ownerPathForSpace(routes.ownerExceptions, spaceId);
}

export function ownerComanagerForSpace(spaceId: string): string {
  return ownerPathForSpace(routes.ownerComanager, spaceId);
}

export function isSpaceDetailPath(pathname: string, spaceId: string): boolean {
  return pathname === routes.spaceDetail(spaceId);
}

/**
 * Return-guard cancel destination for major info-edit pages: the same page
 * the in-page 취소 button (or header leave, for profile info) goes to.
 * Returns null outside those pages. Exception/hours *list* pages are views,
 * not edit forms, and are intentionally excluded.
 * - Owner store edit / new-store / hours editor → 사장님홈.
 * - Owner exception (휴무일) form → 휴무일 목록.
 * - Profile info (nickname/phone/interest regions) → 기본 홈.
 * - Admin store edit / new-store / hours editor → 매장 목록.
 * - Admin exception form → 해당 매장의 휴무일 목록.
 */
export function majorEditCancelPath(pathname: string): string | null {
  if (
    pathname === routes.ownerEdit ||
    pathname === routes.ownerNewSpace ||
    pathname === routes.ownerHours
  ) {
    return routes.owner;
  }
  if (pathname.startsWith(`${routes.ownerExceptions}/`)) {
    return routes.ownerExceptions;
  }
  if (pathname === routes.profileInfo) {
    return routes.spaceList;
  }
  if (
    pathname === routes.adminSpaceNew ||
    (pathname.startsWith(`${routes.adminSpaces}/`) && pathname.endsWith("/edit"))
  ) {
    return routes.adminSpaces;
  }
  const segments = pathname.split("/"); // ["", "admin", "spaces", id, ...rest]
  const adminSpaceId = segments[3];
  if (
    segments[1] === "admin" &&
    segments[2] === "spaces" &&
    adminSpaceId &&
    segments.length === 5 &&
    segments[4] === "hours"
  ) {
    return routes.adminSpaces;
  }
  if (
    segments[1] === "admin" &&
    segments[2] === "spaces" &&
    adminSpaceId &&
    segments.length === 6 &&
    segments[4] === "exceptions"
  ) {
    return routes.adminSpaceExceptions(adminSpaceId);
  }
  return null;
}

/** True for the default home the return guard sends people back to. */
export function isHomePathname(pathname: string): boolean {
  return pathname === routes.home || pathname === routes.spaceList;
}

/** Append Next.js `searchParams` onto a path (legacy redirect helpers). */
export function pathWithSearchParams(
  path: string,
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") {
      query.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        query.append(key, item);
      }
    }
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

/** True for `/space/:id` (not the public list `/home`). */
export function isSpaceDetailPathname(pathname: string): boolean {
  if (!pathname.startsWith("/space/")) {
    return false;
  }
  const rest = pathname.slice("/space/".length);
  return rest.length > 0 && !rest.includes("/");
}
