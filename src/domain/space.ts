/**
 * Platform-agnostic space domain.
 * Keep this module free of Next.js, DOM, and React so web and native clients can share it.
 */

import { spaceMatchesAnyInterestRegion } from "@/domain/interest-region";
import type { SpaceBookingRules } from "@/domain/reservation-availability";

export type SpaceReserver = {
  id: string;
  imageUrl: string;
};

/** Liked (단골) member with activity timestamps for avatar ordering. */
export type SpaceRegularMember = {
  userId: string;
  /** ISO timestamp when like/단골 was approved. */
  likedAt: string;
  /** ISO timestamp of this member's most recent reservation; empty if none. */
  lastReservedAt: string;
  imageUrl: string;
};

/** Public URL id length for `/space/:id` (opaque, not name-derived). */
export const SPACE_PUBLIC_ID_LENGTH = 12;

const SPACE_PUBLIC_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** True when `value` is a 12-char lowercase alphanumeric space public id. */
export function isSpacePublicId(value: string): boolean {
  return (
    value.length === SPACE_PUBLIC_ID_LENGTH &&
    /^[0-9a-z]+$/.test(value)
  );
}

/**
 * Opaque space id for public URLs (`/space/:id`).
 * Not derived from the store name — reduces guessable deep links.
 */
export function createSpaceId(): string {
  const bytes = new Uint8Array(SPACE_PUBLIC_ID_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let index = 0; index < SPACE_PUBLIC_ID_LENGTH; index += 1) {
    out += SPACE_PUBLIC_ID_ALPHABET[bytes[index]! % SPACE_PUBLIC_ID_ALPHABET.length];
  }
  return out;
}

export type SpaceItem = {
  id: string;
  name: string;
  address: string;
  tagline: string;
  description: string;
  /** Gallery URLs in display order: hero → menu → other. List thumbnail uses [0]. */
  images: string[];
  contact: string;
  onlineLink: string;
  /** Liked (단골) user count. Display with displayLikeCount(). */
  totalLikeCount: number;
  /** Cumulative reservation count for home-feed ranking. */
  totalReservationCount: number;
  /** ISO timestamp of the most recent reservation on this space. */
  lastReservedAt: string;
  /** ISO timestamp of the most recent like/단골 승인; empty when none. */
  lastLikedAt: string;
  /**
   * Avatar stack: liked users sorted by recent reservation, then recent like.
   * UI caps display (e.g. 7); uncapped length equals totalLikeCount.
   */
  recentReservers: SpaceReserver[];
  /** Full notice text; blank lines are significant. */
  notice: string;
  /** Weekly hours, one display line per weekday (월…일). */
  weeklyHoursLines: string[];
  /** Owner booking window + weekly hours + exceptions for reservation chat. */
  booking: SpaceBookingRules;
  /** Session viewer already liked this space. */
  likedByCurrentUser?: boolean;
  /** ISO timestamp when the store was registered. */
  createdAt: string;
  /**
   * Session viewer is this space's store admin (사장님 매칭).
   * Cannot 단골-register; heart stays outline like a non-liked state.
   */
  viewerOwnsSpace?: boolean;
  /** Matched store-admin email — chat speaker avatar / initial fallback. */
  storeAdminEmail?: string;
  /** Matched store-admin profile image URL for reservation-chat speaker glyph. */
  storeAdminAvatarUrl?: string;
  /** 매장 프로필 이미지 (empty/undefined → follow the owner account's image). */
  storeProfileImageUrl?: string;
};

/**
 * Avatar for the store acting as a store (chat speaker etc.):
 * the store's own profile image, else the owner account's personal image.
 */
export function resolveStoreSpeakerAvatarUrl(
  storeProfileImageUrl: string | null | undefined,
  ownerAvatarUrl: string | null | undefined,
): string {
  return storeProfileImageUrl?.trim() || ownerAvatarUrl?.trim() || "";
}

/** Store admin cannot register as 단골 on their own matched space. */
export function canViewerRegisterSpaceLike(space: Pick<SpaceItem, "viewerOwnsSpace">): boolean {
  return !space.viewerOwnsSpace;
}

/** Avatar order among likers: recent reservation → recent like → userId. */
export function sortSpaceRegularMembers(
  members: readonly SpaceRegularMember[],
): SpaceRegularMember[] {
  return [...members].sort((a, b) => {
    const aReserved = Date.parse(a.lastReservedAt) || 0;
    const bReserved = Date.parse(b.lastReservedAt) || 0;
    if (bReserved !== aReserved) {
      return bReserved - aReserved;
    }
    const aLiked = Date.parse(a.likedAt) || 0;
    const bLiked = Date.parse(b.likedAt) || 0;
    if (bLiked !== aLiked) {
      return bLiked - aLiked;
    }
    return a.userId.localeCompare(b.userId);
  });
}

export function spaceRegularsToAvatarStack(
  members: readonly SpaceRegularMember[],
): SpaceReserver[] {
  return sortSpaceRegularMembers(members).map((member) => ({
    id: member.userId,
    imageUrl: member.imageUrl,
  }));
}

/** Logged-in home: empty “내가 애정하는 단골집” body copy. */
export const MY_LIKED_SPACES_EMPTY_MESSAGE =
  "아직 애정하는 단골집이 없네요.\n'+' 버튼으로 단골 맺기를 요청하세요.";

/**
 * Heart count shown in UI — the actual number of approved likers (단골).
 * No minimum floor: a space with no likers shows 0.
 */
export function displayLikeCount(totalLikeCount: number): number {
  return Math.max(0, Math.floor(totalLikeCount));
}

/** Build a tel: href from free-form contact text. Empty when no digits. */
export function toTelHref(contact: string): string {
  const digits = contact.replace(/\D/g, "");
  return digits ? `tel:${digits}` : "";
}

/** Shown for 1s on the address line after a successful clipboard copy. */
export const SPACE_ADDRESS_COPIED_MESSAGE = "주소가 복사되었습니다.";

/** Clipboard payload: `[매장명] 주소 - detailUrl`. */
export function formatSpaceAddressClipboardText(input: {
  name: string;
  address: string;
  pageUrl: string;
}): string {
  const name = input.name.trim() || "매장";
  const address = input.address.trim();
  const pageUrl = input.pageUrl.trim();
  return `[${name}] ${address} - ${pageUrl}`;
}

function compareSpacesByHomeFeedTail(
  a: SpaceItem,
  b: SpaceItem,
  interestRegions: readonly string[],
): number {
  const regions = interestRegions.filter((label) => label.trim().length > 0);
  if (regions.length > 0) {
    const aMatch = spaceMatchesAnyInterestRegion(a.address, regions) ? 1 : 0;
    const bMatch = spaceMatchesAnyInterestRegion(b.address, regions) ? 1 : 0;
    if (bMatch !== aMatch) {
      return bMatch - aMatch;
    }
  }

  const aReserved = Date.parse(a.lastReservedAt) || 0;
  const bReserved = Date.parse(b.lastReservedAt) || 0;
  if (bReserved !== aReserved) {
    return bReserved - aReserved;
  }

  const aLiked = Date.parse(a.lastLikedAt) || 0;
  const bLiked = Date.parse(b.lastLikedAt) || 0;
  if (bLiked !== aLiked) {
    return bLiked - aLiked;
  }

  const aReservationCount = Number(a.totalReservationCount) || 0;
  const bReservationCount = Number(b.totalReservationCount) || 0;
  if (bReservationCount !== aReservationCount) {
    return bReservationCount - aReservationCount;
  }

  const aLikeCount = Number(a.totalLikeCount) || 0;
  const bLikeCount = Number(b.totalLikeCount) || 0;
  if (bLikeCount !== aLikeCount) {
    return bLikeCount - aLikeCount;
  }

  return a.name.localeCompare(b.name, "ko");
}

/**
 * Home feed (below 내 단골) order:
 * 0) newly registered stores (within NEW_SPACE_PRIORITY_DAYS)
 * 1) interest-region match (skipped when regions empty)
 * 2) most recently reserved
 * 3) most recently liked
 * 4) cumulative reservations
 * 5) cumulative likes
 * 6) name
 */
/** Newly registered stores get home-feed priority for this many days. */
export const NEW_SPACE_PRIORITY_DAYS = 7;

const NEW_SPACE_PRIORITY_MS = NEW_SPACE_PRIORITY_DAYS * 24 * 60 * 60 * 1000;

/** True when the store was registered within the priority window. */
export function isNewSpaceForHomeFeed(
  createdAt: string | undefined,
  nowMs: number = Date.now(),
): boolean {
  const createdMs = Date.parse(createdAt ?? "");
  if (!Number.isFinite(createdMs)) {
    return false;
  }
  return nowMs - createdMs >= 0 && nowMs - createdMs < NEW_SPACE_PRIORITY_MS;
}

export function sortSpacesForHomeFeed(
  spaces: SpaceItem[],
  interestRegions: readonly string[] = [],
): SpaceItem[] {
  const nowMs = Date.now();
  return [...spaces].sort((a, b) => {
    // Newest stores first; ties fall through to the 1–6 rules below.
    const aNew = isNewSpaceForHomeFeed(a.createdAt, nowMs) ? 1 : 0;
    const bNew = isNewSpaceForHomeFeed(b.createdAt, nowMs) ? 1 : 0;
    if (aNew !== bNew) {
      return bNew - aNew;
    }
    return compareSpacesByHomeFeedTail(a, b, interestRegions);
  });
}

/**
 * 「내가 애정하는 단골집」 order:
 * 1) upcoming approved visit soonest-first (booked spaces before unbooked)
 * 2) interest-region match (skipped when regions empty)
 * 3) most recently reserved
 * 4) most recently liked
 * 5) cumulative reservations
 * 6) cumulative likes
 * 7) name
 */
export function sortMyLikedSpacesForHome(
  spaces: SpaceItem[],
  upcomingStartsAtMsBySpaceId: Readonly<Record<string, number>> = {},
  interestRegions: readonly string[] = [],
): SpaceItem[] {
  return [...spaces].sort((a, b) => {
    const aStart = upcomingStartsAtMsBySpaceId[a.id];
    const bStart = upcomingStartsAtMsBySpaceId[b.id];
    const aBooked = typeof aStart === "number" && Number.isFinite(aStart);
    const bBooked = typeof bStart === "number" && Number.isFinite(bStart);
    if (aBooked && bBooked && aStart !== bStart) {
      // 다가오는 예약일: sooner visit first.
      return aStart - bStart;
    }
    if (aBooked !== bBooked) {
      return aBooked ? -1 : 1;
    }
    return compareSpacesByHomeFeedTail(a, b, interestRegions);
  });
}

/** Home loved-stores search: match store name or address (case-insensitive). */
export function spaceMatchesHomeSearchQuery(
  space: Pick<SpaceItem, "name" | "address">,
  query: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase("ko-KR");
  if (!needle) {
    return true;
  }
  const name = space.name.trim().toLocaleLowerCase("ko-KR");
  const address = space.address.trim().toLocaleLowerCase("ko-KR");
  return name.includes(needle) || address.includes(needle);
}

/** @deprecated Prefer sortSpacesForHomeFeed — recent reservation then like then name. */
export function sortSpacesByRecentReservationDesc(spaces: SpaceItem[]): SpaceItem[] {
  return sortSpacesForHomeFeed(spaces, []);
}

/** Spaces the current user liked, ordered by my-liked home rules (no visit map). */
export function filterSpacesByLikedIds(
  spaces: SpaceItem[],
  likedSpaceIds: readonly string[],
): SpaceItem[] {
  const liked = new Set(likedSpaceIds);
  return sortMyLikedSpacesForHome(
    spaces.filter((space) => liked.has(space.id)),
    {},
    [],
  );
}
