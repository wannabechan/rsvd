/**
 * Admin space (매장) domain — schedules and listing metadata.
 * Keep free of React/Next/DOM.
 */

import type { BusinessRegistration } from "@/domain/business-registration";
import {
  normalizeOwnerPlaylistLink,
  type OwnerPlaylistLink,
} from "@/domain/owner-playlist";
import type { SpaceRegularMember } from "@/domain/space";

export const WEEKDAY_KEYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;

export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export function isWeekdayKey(value: unknown): value is WeekdayKey {
  return typeof value === "string" && (WEEKDAY_KEYS as readonly string[]).includes(value);
}

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: "월요일",
  tue: "화요일",
  wed: "수요일",
  thu: "목요일",
  fri: "금요일",
  sat: "토요일",
  sun: "일요일",
};

export const WEEKDAY_SHORT: Record<WeekdayKey, string> = {
  mon: "M",
  tue: "T",
  wed: "W",
  thu: "T",
  fri: "F",
  sat: "S",
  sun: "S",
};

export type TimeSlot = {
  id: string;
  start: string; // HH:mm
  end: string;
  intervalMinutes: number;
  maxReservations: number;
  extraBufferDays: number;
};

export type WeekdaySchedule = {
  slots: TimeSlot[];
};

export type ExceptionKind = "closed" | "open";

export type ExceptionDateRange = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  kind: ExceptionKind;
};

/** Full admin-managed space attributes. */
export type AdminSpace = {
  id: string;
  name: string;
  adminEmail: string;
  /**
   * Notice body as a single text blob (preserves blank lines).
   * Legacy Redis rows may still be string[]; normalize with normalizeNoticesText().
   */
  notices: string;
  /** Kakao search base address (road/jibun + building extras). */
  address: string;
  /** Optional unit line (동·호수 등); joined for public display. */
  addressDetail: string;
  contact: string;
  /** Invite channel used when the store was onboarded (read-only in admin UI). */
  inviteChannel: string;
  /** Invite handle / id (read-only); typically space name without spaces. */
  inviteHandle: string;
  heroImage: string;
  /**
   * 매장 프로필 이미지 (stored space-image URL). Empty = follow the owner
   * account's personal profile image. Used wherever the store speaks/appears
   * as a store (reservation-chat speaker glyph); personal activity keeps the
   * owner's own profile image.
   */
  profileImage?: string;
  /**
   * 사업자등록증 — saved only after 국세청 진위확인 passed.
   * Absent on stores created before this field existed.
   */
  businessRegistration?: BusinessRegistration;
  menuImages: string[];
  otherImages: string[];
  /** 예약여유일 */
  bookingBufferDays: number;
  /** 최대예약가능일 */
  maxBookingDays: number;
  minPartySize: number;
  maxPartySize: number;
  /**
   * 현재예약수 — stored count of members with a reservation on this space.
   * Kept in sync with regularMembers (see syncAdminSpaceStats).
   */
  currentReservationCount: number;
  /** Cumulative reservations for public home-feed ranking. */
  totalReservationCount: number;
  active: boolean;
  /**
   * Admin 손익관리 feature flag for this store.
   * Missing/legacy rows normalize to false (off).
   */
  profitManagementEnabled: boolean;
  /**
   * Per-store RSV Club (rsvclub2) integration flag.
   * Missing/legacy rows normalize to false (off).
   * Interactive only while platform RSV Club 연동 is on; platform off
   * cascades all stores to false.
   */
  rsvClubIntegrationEnabled: boolean;
  /**
   * Linked RSV Club space id (`spaces._id` hex). Empty when not linked.
   */
  rsvClubSpaceId: string;
  /**
   * Cached RSV Club space name for admin table display. Empty when not linked.
   */
  rsvClubSpaceName: string;
  /**
   * Cached Club maxCapacity for party-size clamp when linked. 0 when not linked.
   */
  rsvClubMaxCapacity: number;
  /**
   * ISO timestamp when owner-demotion deactivated this store.
   * Empty when never demotion-deactivated. While set, reactivation is
   * blocked and the row is purged after {@link SPACE_PURGE_AFTER_MS}.
   */
  deactivatedAt: string;
  weeklyHours: Record<WeekdayKey, WeekdaySchedule>;
  exceptions: ExceptionDateRange[];
  /**
   * 단골목록 — 라이크 승인된 사용자 id 목록 (regularMembers와 동기).
   * Approval workflow comes later; seed/admin may set directly.
   */
  regularUserIds: string[];
  /**
   * Liked members with per-user reservation/like times for public avatar stacks.
   * Source of truth for 단골수 / reservation-derived stats when present.
   */
  regularMembers: SpaceRegularMember[];
  /** ISO timestamp of most recent reservation; empty when none. */
  lastReservedAt: string;
  /** ISO timestamp of most recent like/단골 승인; empty when none. */
  lastLikedAt: string;
  /**
   * True when created from a completed 매장후보 (사장님 인증).
   * Inactive drafts may omit otherwise-required fields until activated.
   */
  createdFromCandidate: boolean;
  /**
   * Email of the member who requested 단골집 등록 (founding liker).
   * Distinct from adminEmail (store owner / 매장 계정).
   */
  foundingApplicantEmail: string;
  /**
   * 단골 members who unliked. Kept (with lastReservedAt) so a later re-like
   * restores their recent-reservation time, and so the founder auto-liker
   * repair does not silently re-add someone who unliked.
   */
  formerRegularMembers?: SpaceRegularMember[];
  /** ISO timestamp when the catalog space was created. */
  createdAt: string;
  /**
   * Owner-shared music playlist (YouTube / Spotify / Melon).
   * Null/omitted when unset.
   */
  musicPlaylist?: OwnerPlaylistLink | null;
};

export const SPACE_NAME_PLACEHOLDER = "매장 이름을 적어주세요.";
export const SPACE_NOTICE_PLACEHOLDER = "손님들께 알려드릴 사항을 적어주세요.";

/** 30 days after owner-demotion deactivation → hard-delete catalog row. */
export const SPACE_PURGE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizeSpaceDeactivatedAt(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  return Number.isFinite(Date.parse(trimmed)) ? trimmed : "";
}

/** Owner-demotion inactive stores cannot be toggled active again. */
export function isOwnerDemotionDeactivated(
  space: Pick<AdminSpace, "deactivatedAt">,
): boolean {
  return Boolean(normalizeSpaceDeactivatedAt(space.deactivatedAt));
}

export function spacePurgeAtMs(
  space: Pick<AdminSpace, "deactivatedAt">,
): number | null {
  const deactivatedAt = normalizeSpaceDeactivatedAt(space.deactivatedAt);
  if (!deactivatedAt) {
    return null;
  }
  return Date.parse(deactivatedAt) + SPACE_PURGE_AFTER_MS;
}

export function isSpacePurgeDue(
  space: Pick<AdminSpace, "active" | "deactivatedAt">,
  nowMs = Date.now(),
): boolean {
  if (space.active !== false) {
    return false;
  }
  const purgeAt = spacePurgeAtMs(space);
  return purgeAt != null && nowMs >= purgeAt;
}

/** Force-inactive + stamp demotion purge clock (idempotent if already set). */
export function withOwnerDemotionDeactivation(
  space: AdminSpace,
  deactivatedAtIso: string,
): AdminSpace {
  return {
    ...space,
    active: false,
    deactivatedAt: normalizeSpaceDeactivatedAt(space.deactivatedAt) || deactivatedAtIso,
  };
}

/** Whole days remaining until hard delete (ceil); 0 when due/overdue. */
export function spacePurgeRemainingDays(
  space: Pick<AdminSpace, "deactivatedAt">,
  nowMs = Date.now(),
): number | null {
  const purgeAt = spacePurgeAtMs(space);
  if (purgeAt == null) {
    return null;
  }
  return Math.max(0, Math.ceil((purgeAt - nowMs) / (24 * 60 * 60 * 1000)));
}

export function formatSpacePurgeCountdownLabel(
  space: Pick<AdminSpace, "deactivatedAt">,
  nowMs = Date.now(),
): string | null {
  const days = spacePurgeRemainingDays(space, nowMs);
  if (days == null) {
    return null;
  }
  return `${days}일 후 완전 삭제`;
}

/** Form order; menu/other images are never required. */
export const ADMIN_SPACE_REQUIRED_FIELD_KEYS = [
  "name",
  "address",
  "contact",
  "adminEmail",
  "inviteChannel",
  "inviteHandle",
  "notices",
  "heroImage",
  "bookingBufferDays",
  "maxBookingDays",
  "minPartySize",
  "maxPartySize",
] as const;

export type AdminSpaceRequiredFieldKey =
  (typeof ADMIN_SPACE_REQUIRED_FIELD_KEYS)[number];

export const ADMIN_SPACE_REQUIRED_FIELD_MESSAGE = "필수 입력 사항입니다.";

/** Same-account duplicate store name at save time. */
export const ADMIN_SPACE_DUPLICATE_NAME_MESSAGE = "이미 등록된 매장 명칭입니다.";

/**
 * Store-name comparison key: all whitespace removed + lowercased, so
 * "우리 집 " and "우리집" count as the same name within one owner account.
 */
export function normalizeSpaceNameForCompare(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

export type AdminSpaceRequiredFieldValues = {
  name: string;
  address: string;
  contact: string;
  adminEmail: string;
  inviteChannel: string;
  inviteHandle: string;
  notices: string;
  heroImage: string;
  /** Raw input strings (or String(number) from API). */
  bookingBufferDays: string;
  maxBookingDays: string;
  minPartySize: string;
  maxPartySize: string;
};

function isAdminSpaceRequiredFieldFilled(
  key: AdminSpaceRequiredFieldKey,
  fields: AdminSpaceRequiredFieldValues,
): boolean {
  if (key === "notices") {
    return Boolean(normalizeNoticesText(fields.notices).trim());
  }
  if (key === "bookingBufferDays" || key === "maxBookingDays") {
    const raw = fields[key].trim();
    if (!raw) {
      return false;
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0;
  }
  if (key === "minPartySize" || key === "maxPartySize") {
    const raw = fields[key].trim();
    if (!raw) {
      return false;
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= 1;
  }
  return Boolean(fields[key].trim());
}

/** Missing required keys in form order (menu/other images excluded). */
export function adminSpaceMissingRequiredFields(
  fields: AdminSpaceRequiredFieldValues,
): AdminSpaceRequiredFieldKey[] {
  return ADMIN_SPACE_REQUIRED_FIELD_KEYS.filter(
    (key) => !isAdminSpaceRequiredFieldFilled(key, fields),
  );
}

/** Required fields except menu/other images. Returns Korean error or null. */
export function adminSpaceRequiredFieldsError(
  fields: AdminSpaceRequiredFieldValues,
): string | null {
  const missing = adminSpaceMissingRequiredFields(fields);
  if (missing.length === 0) {
    return null;
  }
  return ADMIN_SPACE_REQUIRED_FIELD_MESSAGE;
}

/** Map editable API/catalog numbers into required-field string bag. */
export function adminSpaceRequiredFieldValuesFromEditable(fields: {
  name: string;
  address: string;
  contact: string;
  adminEmail: string;
  inviteChannel?: string;
  inviteHandle?: string;
  notices: string;
  heroImage: string;
  bookingBufferDays: number;
  maxBookingDays: number;
  minPartySize: number;
  maxPartySize: number;
}): AdminSpaceRequiredFieldValues {
  return {
    name: fields.name,
    address: fields.address,
    contact: fields.contact,
    adminEmail: fields.adminEmail,
    inviteChannel: fields.inviteChannel ?? "",
    inviteHandle: fields.inviteHandle ?? "",
    notices: fields.notices,
    heroImage: fields.heroImage,
    bookingBufferDays: String(fields.bookingBufferDays),
    maxBookingDays: String(fields.maxBookingDays),
    minPartySize: String(fields.minPartySize),
    maxPartySize: String(fields.maxPartySize),
  };
}

/**
 * Candidate-created stores always count the 단골 등록 요청자 as a liker,
 * even while the space is still an inactive draft (not publicly exposed).
 * Do not use the store adminEmail here — that is the 매장 계정.
 */
export function withCandidateApplicantAsLiker(
  space: AdminSpace,
  applicant: Pick<SpaceRegularMember, "userId" | "imageUrl"> & {
    likedAt?: string;
  },
): AdminSpace {
  if (!space.createdFromCandidate || !applicant.userId.trim()) {
    return syncAdminSpaceStats(space);
  }
  const userId = applicant.userId.trim();
  const members = Array.isArray(space.regularMembers)
    ? [...space.regularMembers]
    : [];
  const knownIds = new Set([
    ...members.map((member) => member.userId),
    ...(space.regularUserIds ?? []),
  ]);
  const likedAt =
    applicant.likedAt?.trim() ||
    space.lastLikedAt ||
    space.createdAt ||
    new Date().toISOString();

  if (knownIds.has(userId)) {
    if (members.some((member) => member.userId === userId)) {
      return syncAdminSpaceStats(space);
    }
    members.unshift({
      userId,
      likedAt,
      lastReservedAt: "",
      imageUrl: applicant.imageUrl,
    });
    return syncAdminSpaceStats({
      ...space,
      regularMembers: members,
      lastLikedAt: space.lastLikedAt || likedAt,
    });
  }

  return syncAdminSpaceStats({
    ...space,
    regularMembers: [
      {
        userId,
        likedAt,
        lastReservedAt: "",
        imageUrl: applicant.imageUrl,
      },
      ...members,
    ],
    lastLikedAt: space.lastLikedAt || likedAt,
  });
}

/** Owner store-info registration complete (all required fields filled). */
export function isOwnerSpaceInfoComplete(space: AdminSpace): boolean {
  return (
    adminSpaceMissingRequiredFields(
      adminSpaceRequiredFieldValuesFromEditable({
        name: space.name,
        address: space.address,
        contact: space.contact,
        adminEmail: space.adminEmail,
        inviteChannel: space.inviteChannel,
        inviteHandle: space.inviteHandle,
        notices: normalizeNoticesText(space.notices),
        heroImage: space.heroImage,
        bookingBufferDays: space.bookingBufferDays,
        maxBookingDays: space.maxBookingDays,
        minPartySize: space.minPartySize,
        maxPartySize: space.maxPartySize,
      }),
    ).length === 0
  );
}

/** 단골수 from stored regularMembers (fallback: regularUserIds). */
export function adminSpaceRegularCount(space: AdminSpace): number {
  if (Array.isArray(space.regularMembers) && space.regularMembers.length > 0) {
    return space.regularMembers.length;
  }
  return space.regularUserIds?.length ?? 0;
}

/** 현재예약수 from stored currentReservationCount. */
export function adminSpaceReservationCount(space: AdminSpace): number {
  const stored = Number(space.currentReservationCount);
  return Number.isFinite(stored) && stored >= 0 ? stored : 0;
}

/**
 * Align id list with regularMembers when that array is present.
 * currentReservationCount stays the stored live booking count (0 until real reservations).
 */
/** Infer createdAt from `space-{base36ms}-…` ids when missing on legacy rows. */
export function inferCreatedAtFromSpaceId(id: string): string {
  const match = /^space-([a-z0-9]+)-/i.exec(id.trim());
  if (!match) {
    return "";
  }
  const ms = Number.parseInt(match[1], 36);
  if (!Number.isFinite(ms) || ms < 1_000_000_000_000 || ms > 9_999_999_999_999) {
    return "";
  }
  return new Date(ms).toISOString();
}

export function normalizeSpaceCreatedAt(space: AdminSpace): string {
  if (typeof space.createdAt === "string" && space.createdAt.trim()) {
    return space.createdAt.trim();
  }
  return inferCreatedAtFromSpaceId(space.id);
}

/** Display YYYY-MM-DD for admin tables. */
export function formatSpaceCreatedAt(createdAt: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(createdAt)) {
    return createdAt.slice(0, 10);
  }
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) {
    return createdAt || "—";
  }
  return new Date(parsed).toISOString().slice(0, 10);
}

export const ADMIN_SPACE_SORT_KEYS = [
  "name",
  "createdAt",
  "openDays",
  "reservationCount",
  "regularCount",
  "active",
] as const;

/** Admin spaces table: 손익관리 column (settings neighbor). */
export const ADMIN_SPACE_PROFIT_MANAGEMENT_COLUMN_LABEL = "손익관리";

/** Admin spaces table: RSV Club column (profit neighbor). */
export const ADMIN_SPACE_RSV_CLUB_COLUMN_LABEL = "RSV Club";

export type AdminSpaceSortKey = (typeof ADMIN_SPACE_SORT_KEYS)[number];
export type AdminSpaceSortDir = "asc" | "desc";

export function compareAdminSpaces(
  a: AdminSpace,
  b: AdminSpace,
  key: AdminSpaceSortKey,
  dir: AdminSpaceSortDir,
): number {
  const sign = dir === "asc" ? 1 : -1;
  if (key === "createdAt") {
    const aMs = Date.parse(normalizeSpaceCreatedAt(a)) || 0;
    const bMs = Date.parse(normalizeSpaceCreatedAt(b)) || 0;
    if (aMs !== bMs) {
      return (aMs - bMs) * sign;
    }
  } else if (key === "openDays") {
    const compared = openWeekdays(a).length - openWeekdays(b).length;
    if (compared !== 0) {
      return compared * sign;
    }
  } else if (key === "reservationCount") {
    const compared =
      adminSpaceReservationCount(a) - adminSpaceReservationCount(b);
    if (compared !== 0) {
      return compared * sign;
    }
  } else if (key === "regularCount") {
    const compared = adminSpaceRegularCount(a) - adminSpaceRegularCount(b);
    if (compared !== 0) {
      return compared * sign;
    }
  } else if (key === "active") {
    const compared = Number(a.active) - Number(b.active);
    if (compared !== 0) {
      return compared * sign;
    }
  } else {
    const left = String(a[key] ?? "").toLowerCase();
    const right = String(b[key] ?? "").toLowerCase();
    const compared = left.localeCompare(right, "ko");
    if (compared !== 0) {
      return compared * sign;
    }
  }
  return a.id.localeCompare(b.id);
}

export function sortAdminSpaces(
  spaces: readonly AdminSpace[],
  key: AdminSpaceSortKey,
  dir: AdminSpaceSortDir,
): AdminSpace[] {
  return [...spaces].sort((a, b) => compareAdminSpaces(a, b, key, dir));
}

export function syncAdminSpaceStats(space: AdminSpace): AdminSpace {
  const withInvite = withInviteFields(space);
  const notices = normalizeNoticesText(withInvite.notices);
  const addressDetail = normalizeAddressDetail(withInvite.addressDetail);
  const createdFromCandidate = Boolean(withInvite.createdFromCandidate);
  const createdAt = normalizeSpaceCreatedAt(withInvite);
  const deactivatedAt = normalizeSpaceDeactivatedAt(withInvite.deactivatedAt);
  const profitManagementEnabled = Boolean(
    withInvite.profitManagementEnabled,
  );
  const rsvClubIntegrationEnabled = Boolean(
    withInvite.rsvClubIntegrationEnabled,
  );
  const rsvClubSpaceId =
    typeof withInvite.rsvClubSpaceId === "string"
      ? withInvite.rsvClubSpaceId.trim()
      : "";
  const rsvClubSpaceName =
    typeof withInvite.rsvClubSpaceName === "string"
      ? withInvite.rsvClubSpaceName.trim()
      : "";
  const rsvClubMaxCapacityRaw = Math.floor(
    Number(withInvite.rsvClubMaxCapacity) || 0,
  );
  const rsvClubMaxCapacity =
    rsvClubIntegrationEnabled && rsvClubMaxCapacityRaw > 0
      ? rsvClubMaxCapacityRaw
      : 0;
  const foundingApplicantEmail =
    typeof withInvite.foundingApplicantEmail === "string"
      ? withInvite.foundingApplicantEmail.trim().toLowerCase()
      : "";
  const musicPlaylist = normalizeOwnerPlaylistLink(withInvite.musicPlaylist);
  const members = Array.isArray(withInvite.regularMembers)
    ? withInvite.regularMembers
    : [];
  if (members.length === 0) {
    return {
      ...withInvite,
      notices,
      addressDetail,
      createdFromCandidate,
      foundingApplicantEmail,
      createdAt,
      deactivatedAt,
      profitManagementEnabled,
      rsvClubIntegrationEnabled,
      rsvClubSpaceId: rsvClubIntegrationEnabled ? rsvClubSpaceId : "",
      rsvClubSpaceName: rsvClubIntegrationEnabled ? rsvClubSpaceName : "",
      rsvClubMaxCapacity,
      musicPlaylist,
      regularUserIds: withInvite.regularUserIds ?? [],
      regularMembers: withInvite.regularMembers ?? [],
      currentReservationCount: adminSpaceReservationCount(withInvite),
    };
  }
  return {
    ...withInvite,
    notices,
    addressDetail,
    createdFromCandidate,
    foundingApplicantEmail,
    createdAt,
    deactivatedAt,
    profitManagementEnabled,
    rsvClubIntegrationEnabled,
    rsvClubSpaceId: rsvClubIntegrationEnabled ? rsvClubSpaceId : "",
    rsvClubSpaceName: rsvClubIntegrationEnabled ? rsvClubSpaceName : "",
    rsvClubMaxCapacity,
    musicPlaylist,
    regularMembers: members,
    regularUserIds: members.map((member) => member.userId),
    currentReservationCount: adminSpaceReservationCount(withInvite),
  };
}

export function openWeekdays(space: AdminSpace): WeekdayKey[] {
  return WEEKDAY_KEYS.filter((day) => space.weeklyHours[day].slots.length > 0);
}

export function formatExceptionKind(kind: ExceptionKind): string {
  return kind === "closed" ? "예외휴무" : "예외영업";
}

export function isExceptionKind(value: unknown): value is ExceptionKind {
  return value === "closed" || value === "open";
}

/** YYYY-MM-DD calendar date. */
export function isExceptionDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function createExceptionId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `ex-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function exceptionDateRangeError(input: {
  startDate: string;
  endDate: string;
  kind: ExceptionKind | null | undefined;
}): string | null {
  if (!isExceptionDateString(input.startDate)) {
    return "시작일을 선택해 주세요.";
  }
  if (!isExceptionDateString(input.endDate)) {
    return "종료일을 선택해 주세요.";
  }
  if (input.endDate < input.startDate) {
    return "종료일은 시작일 이후여야 합니다.";
  }
  if (!isExceptionKind(input.kind)) {
    return "예외 유형을 선택해 주세요.";
  }
  return null;
}

export function normalizeExceptionDateRange(
  input: {
    id?: string;
    startDate: string;
    endDate: string;
    kind: ExceptionKind;
  },
): ExceptionDateRange {
  return {
    id: input.id?.trim() || createExceptionId(),
    startDate: input.startDate,
    endDate: input.endDate,
    kind: input.kind,
  };
}

export function formatSlotSummary(slot: TimeSlot): string {
  return `${slot.start} - ${slot.end} · 간격 ${slot.intervalMinutes}분 · 구간 예약 허용 ${slot.maxReservations}회`;
}

/** Korean short weekday labels for closed-day summary (목,금,토요일). */
export const WEEKDAY_KO_SHORT: Record<WeekdayKey, string> = {
  mon: "월",
  tue: "화",
  wed: "수",
  thu: "목",
  fri: "금",
  sat: "토",
  sun: "일",
};

/** One open-day line (e.g. `월요일 09:00 - 18:00`). Closed days use `formatClosedDaysLine`. */
export function formatWeekdayHoursLine(
  day: WeekdayKey,
  schedule: WeekdaySchedule | undefined,
): string {
  const label = WEEKDAY_LABELS[day];
  const slots = schedule?.slots ?? [];
  if (slots.length === 0) {
    return `${label} 휴무`;
  }
  const ranges = slots.map((slot) => `${slot.start} - ${slot.end}`).join(", ");
  return `${label} ${ranges}`;
}

/** Grouped closed days: `목,금,토요일 휴무` (single day → `목요일 휴무`). */
export function formatClosedDaysLine(days: WeekdayKey[]): string | null {
  if (days.length === 0) {
    return null;
  }
  const shorts = days.map((day) => WEEKDAY_KO_SHORT[day]);
  if (shorts.length === 1) {
    return `${shorts[0]}요일 휴무`;
  }
  const head = shorts.slice(0, -1).join(",");
  const last = shorts[shorts.length - 1];
  return `${head},${last}요일 휴무`;
}

/**
 * Open days as individual lines (weekday order), then one closed-days line
 * when any weekday has no slots.
 */
export function formatWeeklyHoursLines(
  weeklyHours: Record<WeekdayKey, WeekdaySchedule>,
): string[] {
  const openLines: string[] = [];
  const closedDays: WeekdayKey[] = [];
  for (const day of WEEKDAY_KEYS) {
    const slots = weeklyHours[day]?.slots ?? [];
    if (slots.length === 0) {
      closedDays.push(day);
      continue;
    }
    openLines.push(formatWeekdayHoursLine(day, weeklyHours[day]));
  }
  const closedLine = formatClosedDaysLine(closedDays);
  return closedLine ? [...openLines, closedLine] : openLines;
}

/** Display like `08-20 (목)`. */
export function formatAdminDateLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getUTCDay()];
  return `${match[2]}-${match[3]} (${weekday})`;
}

export function createEmptySlot(): TimeSlot {
  return {
    id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    start: "09:00",
    end: "18:00",
    intervalMinutes: 60,
    maxReservations: 1,
    extraBufferDays: 0,
  };
}

/** Parse API/client weekly-hour slot payloads; null when invalid. */
export function parseWeeklyHourSlots(value: unknown): TimeSlot[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const slots: TimeSlot[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const raw = item as Partial<TimeSlot>;
    const start = typeof raw.start === "string" ? raw.start.trim() : "";
    const end = typeof raw.end === "string" ? raw.end.trim() : "";
    const intervalMinutes = Number(raw.intervalMinutes);
    const maxReservations = Number(raw.maxReservations);
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      return null;
    }
    if (!Number.isFinite(intervalMinutes) || intervalMinutes < 1) {
      return null;
    }
    if (!Number.isFinite(maxReservations) || maxReservations < 1) {
      return null;
    }
    slots.push({
      id:
        typeof raw.id === "string" && raw.id.trim()
          ? raw.id.trim()
          : `slot-${Date.now()}-${slots.length}`,
      start,
      end,
      intervalMinutes: Math.floor(intervalMinutes),
      maxReservations: Math.floor(maxReservations),
      extraBufferDays: 0,
    });
  }
  return slots;
}

/** Minutes from midnight for `HH:MM` (invalid → NaN). */
export function timeStringToMinutes(value: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return Number.NaN;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    return Number.NaN;
  }
  return hours * 60 + minutes;
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.min(Math.max(totalMinutes, 0), 23 * 60 + 59);
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** End time one hour after start (clamped to 23:59). */
export function addOneHourToTimeString(start: string): string {
  const minutes = timeStringToMinutes(start);
  if (!Number.isFinite(minutes)) {
    return "10:00";
  }
  return minutesToTimeString(minutes + 60);
}

/** True when end is strictly earlier than start. */
export function isTimeRangeEndBeforeStart(start: string, end: string): boolean {
  const startMinutes = timeStringToMinutes(start);
  const endMinutes = timeStringToMinutes(end);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {
    return false;
  }
  return endMinutes < startMinutes;
}

/** Inclusive-start / exclusive-end style overlap on the same day. */
export function timeSlotsOverlap(
  a: Pick<TimeSlot, "start" | "end">,
  b: Pick<TimeSlot, "start" | "end">,
): boolean {
  const aStart = timeStringToMinutes(a.start);
  const aEnd = timeStringToMinutes(a.end);
  const bStart = timeStringToMinutes(b.start);
  const bEnd = timeStringToMinutes(b.end);
  if (
    !Number.isFinite(aStart) ||
    !Number.isFinite(aEnd) ||
    !Number.isFinite(bStart) ||
    !Number.isFinite(bEnd)
  ) {
    return false;
  }
  return aStart < bEnd && bStart < aEnd;
}

export function timeSlotOverlapsAny(
  candidate: Pick<TimeSlot, "start" | "end">,
  existing: readonly Pick<TimeSlot, "start" | "end">[],
): boolean {
  return existing.some((slot) => timeSlotsOverlap(candidate, slot));
}

/** Earlier start first; tie-break by end. */
export function sortTimeSlotsByStart(slots: readonly TimeSlot[]): TimeSlot[] {
  return [...slots].sort((a, b) => {
    const startCompared = a.start.localeCompare(b.start);
    if (startCompared !== 0) {
      return startCompared;
    }
    return a.end.localeCompare(b.end);
  });
}

export function cloneDaySlots(
  slots: TimeSlot[],
  day: WeekdayKey,
): TimeSlot[] {
  return slots.map((slot) => ({
    ...slot,
    id: `${day}-${slot.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    extraBufferDays: 0,
  }));
}

export function createEmptyWeekSchedule(): Record<WeekdayKey, WeekdaySchedule> {
  return {
    mon: { slots: [] },
    tue: { slots: [] },
    wed: { slots: [] },
    thu: { slots: [] },
    fri: { slots: [] },
    sat: { slots: [] },
    sun: { slots: [] },
  };
}

/** Space gallery image caps (upload UI + validation). */
export const SPACE_HERO_IMAGE_MAX = 1;
export const SPACE_MENU_IMAGES_MAX = 5;
export const SPACE_OTHER_IMAGES_MAX = 20;

/** Normalize legacy string[] notices or string into one textarea blob. */
export function normalizeNoticesText(notices: unknown): string {
  if (typeof notices === "string") {
    return notices.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }
  if (Array.isArray(notices)) {
    return notices
      .filter((item): item is string => typeof item === "string")
      .join("\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }
  return "";
}

/** @deprecated Use normalizeNoticesText — kept for call-site clarity in forms. */
export function noticesToEditableText(notices: string | string[]): string {
  return normalizeNoticesText(notices);
}

/** Default invite channel for catalog spaces. */
export const SPACE_INVITE_CHANNEL_DEFAULT = "인스타그램";

/** Prefix for admin-registered stores' invite ids. */
export const ADMIN_REGISTER_INVITE_PREFIX = "adminregister";

/**
 * Validate a full-week hours payload (e.g. copied from a previous store).
 * Missing days become closed days; any malformed day rejects the whole input.
 */
export function normalizeWeeklyHoursInput(
  value: unknown,
): Record<WeekdayKey, WeekdaySchedule> | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const source = value as Record<string, unknown>;
  const weeklyHours = createEmptyWeekSchedule();
  for (const day of WEEKDAY_KEYS) {
    const raw = source[day];
    if (raw === undefined) {
      continue;
    }
    // Accept either a schedule object ({ slots }) or a bare slots array.
    const slotSource =
      raw && typeof raw === "object" && "slots" in raw
        ? (raw as { slots?: unknown }).slots
        : raw;
    const slots = parseWeeklyHourSlots(slotSource);
    if (!slots) {
      return null;
    }
    weeklyHours[day] = { slots };
  }
  return weeklyHours;
}

/** Invite id for an admin-registered store (5-digit sequence). */
export function adminRegisterInviteHandle(sequence: number): string {
  const n = Math.max(1, Math.floor(sequence));
  return `${ADMIN_REGISTER_INVITE_PREFIX}${String(n).padStart(SPACE_INVITE_SEQUENCE_DIGITS, "0")}`;
}

/**
 * Next free admin-registered invite id (00001, 00002, ...;
 * skips ids already used anywhere in the catalog).
 */
export function nextAdminRegisterInviteHandle(
  usedHandles: readonly string[],
): string {
  const used = new Set(usedHandles.map(normalizeInviteHandleForCompare));
  for (let sequence = 1; ; sequence += 1) {
    const candidate = adminRegisterInviteHandle(sequence);
    if (!used.has(normalizeInviteHandleForCompare(candidate))) {
      return candidate;
    }
  }
}

/** Invite handle derived from space name (spaces removed). */
export function inviteHandleFromSpaceName(name: string): string {
  return name.replace(/\s+/g, "");
}

/** Invite-id field hint for an owner's 2nd+ store (the id is auto-managed). */
export const SPACE_INVITE_HANDLE_ADDITIONAL_PLACEHOLDER =
  "2번째 매장부터는 생략";

/** Digits of the sequence appended to the first store's invite id. */
export const SPACE_INVITE_SEQUENCE_DIGITS = 5;

function normalizeInviteHandleForCompare(handle: string): string {
  return handle.replace(/\s+/g, "").replace(/^@/, "").toLowerCase();
}

/** Stored invite id for an additional store: first id + 5-digit sequence. */
export function additionalStoreInviteHandle(
  baseHandle: string,
  sequence: number,
): string {
  const n = Math.max(1, Math.floor(sequence));
  return `${baseHandle.trim()}${String(n).padStart(SPACE_INVITE_SEQUENCE_DIGITS, "0")}`;
}

/**
 * Next free stored invite id for an owner's additional store.
 * Starts at 00002 (the 2nd store), then 00003, ...; skips ids already
 * used anywhere in the catalog.
 */
export function nextAdditionalStoreInviteHandle(
  baseHandle: string,
  usedHandles: readonly string[],
): string {
  const used = new Set(usedHandles.map(normalizeInviteHandleForCompare));
  for (let sequence = 2; ; sequence += 1) {
    const candidate = additionalStoreInviteHandle(baseHandle, sequence);
    if (!used.has(normalizeInviteHandleForCompare(candidate))) {
      return candidate;
    }
  }
}

/**
 * Whether a store is the owner's 2nd-or-later store. `ownedNewestFirst` is
 * the owner's stores newest first (the last row is the original store).
 * spaceId null = a store about to be created.
 */
export function isAdditionalOwnerStore(
  ownedNewestFirst: ReadonlyArray<Pick<AdminSpace, "id">>,
  spaceId: string | null,
): boolean {
  if (!spaceId) {
    return ownedNewestFirst.length > 0;
  }
  const original = ownedNewestFirst[ownedNewestFirst.length - 1];
  return Boolean(original) && original!.id !== spaceId;
}

/** Fill invite fields when missing (legacy Redis rows / blank create). */
export function withInviteFields(space: AdminSpace): AdminSpace {
  const inviteChannel =
    typeof space.inviteChannel === "string" && space.inviteChannel.trim()
      ? space.inviteChannel.trim()
      : SPACE_INVITE_CHANNEL_DEFAULT;
  const inviteHandle =
    typeof space.inviteHandle === "string" && space.inviteHandle.trim()
      ? space.inviteHandle.trim()
      : inviteHandleFromSpaceName(space.name);
  if (
    space.inviteChannel === inviteChannel &&
    space.inviteHandle === inviteHandle
  ) {
    return space;
  }
  return {
    ...space,
    inviteChannel,
    inviteHandle,
  };
}

/** Join Kakao base + optional detail for list/detail/clipboard display. */
export function formatSpaceAddress(
  address: string,
  addressDetail: string = "",
): string {
  return [address.trim(), addressDetail.trim()].filter(Boolean).join(" ");
}

export function normalizeAddressDetail(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function createBlankAdminSpace(): AdminSpace {
  return {
    id: "",
    name: "",
    adminEmail: "",
    notices: "",
    address: "",
    addressDetail: "",
    contact: "",
    inviteChannel: SPACE_INVITE_CHANNEL_DEFAULT,
    inviteHandle: "",
    heroImage: "",
    menuImages: [],
    otherImages: [],
    bookingBufferDays: 0,
    maxBookingDays: 30,
    minPartySize: 1,
    maxPartySize: 6,
    createdFromCandidate: false,
    foundingApplicantEmail: "",
    createdAt: "",
    currentReservationCount: 0,
    totalReservationCount: 0,
    active: true,
    profitManagementEnabled: false,
    rsvClubIntegrationEnabled: false,
    rsvClubSpaceId: "",
    rsvClubSpaceName: "",
    rsvClubMaxCapacity: 0,
    deactivatedAt: "",
    weeklyHours: createEmptyWeekSchedule(),
    exceptions: [],
    regularUserIds: [],
    regularMembers: [],
    lastReservedAt: "",
    lastLikedAt: "",
    musicPlaylist: null,
  };
}
