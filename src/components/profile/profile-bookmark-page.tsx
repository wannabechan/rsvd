"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { HeartIcon } from "@/components/ui/heart-icon";
import { AUTO_LIKE_NEW_STORES_LABEL } from "@/domain/auto-like-new-stores";
import {
  fetchBookmarkLoyaltyRanks,
  fetchGuestReservationRequestThreads,
} from "@/data/reservation-request-client";
import { normalizeInterestRegions } from "@/domain/interest-region";
import { listUpcomingApprovedGuestReservations } from "@/domain/profile-calendar";
import {
  hasCompletedReservation,
  hasInProgressReservation,
  UNLIKE_IN_PROGRESS_HINT,
  UNLIKE_LOCKED_HINT,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";
import {
  BOOKMARK_EMPTY_MESSAGE,
  BOOKMARK_UNLIKE_NOTE,
  buildSpaceLoyaltyIndexDisplay,
  formatBookmarkReservationLine,
  formatLoyaltyIndexInlineLabel,
  formatLoyaltyRankBadgeLabel,
  sortBookmarkSpacesByLoyalty,
} from "@/domain/space-reservation-summary";
import {
  canViewerRegisterSpaceLike,
  displayLikeCount,
  sortMyLikedSpacesForHome,
  type SpaceItem,
} from "@/domain/space";
import { patchSpaceLike, replaceSpaceLike } from "@/lib/space-like-state";
import { brandLogos } from "@/lib/brand-assets";
import { routes } from "@/lib/routes";
import { usePatchedSpaces } from "@/lib/space-like-state";

const LIKE_ICON_CLASS = "h-[1.875rem] w-[1.875rem]";

type ProfileBookmarkPageProps = {
  spaces: SpaceItem[];
  /** Rendered under 내 정보 (no page chrome / outer padding). */
  embedded?: boolean;
};

/** 내 단골집 관리 (1열 카드 리스트). */
export function ProfileBookmarkPage({
  spaces,
  embedded = false,
}: ProfileBookmarkPageProps) {
  const router = useRouter();
  const { user, isReady, isLoggedIn, saveAutoLikeNewStores } = useAuth();
  const patchedSpaces = usePatchedSpaces(spaces);
  const autoLikeNewStores = user?.autoLikeNewStores !== false;
  const [autoLikeBusy, setAutoLikeBusy] = useState(false);
  // Favorites as of page entry: un-liked cards stay (so they can be re-liked)
  // and keep their slot; they are gone on the next visit.
  const [sessionFavoriteIds] = useState<string[]>(() =>
    sortMyLikedSpacesForHome(
      patchedSpaces.filter(
        (space) =>
          space.likedByCurrentUser && canViewerRegisterSpaceLike(space),
      ),
      {},
      normalizeInterestRegions(user?.interestRegions),
    ).map((space) => space.id),
  );
  const [records, setRecords] = useState<ReservationRequestRecord[] | null>(
    null,
  );
  const [ranks, setRanks] = useState<Record<string, number> | null>(null);
  // Embedded: parent 내 정보 page ends chrome nav; avoid stalling on ranks.
  useEndChromeBodyNavWhen(
    embedded
      ? true
      : Boolean(isReady && isLoggedIn && records !== null && ranks !== null),
  );

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  useEffect(() => {
    if (!isReady || !isLoggedIn) {
      return;
    }
    let cancelled = false;
    async function load() {
      const [result, ranksResult] = await Promise.all([
        fetchGuestReservationRequestThreads(),
        fetchBookmarkLoyaltyRanks(),
      ]);
      if (!cancelled) {
        setRecords(result.ok ? result.requests : []);
        setRanks(ranksResult.ok ? (ranksResult.ranks ?? {}) : {});
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn]);

  if (!isReady || !isLoggedIn || records === null || ranks === null) {
    return (
      <ChromeBodyLoadingMessage
        className={embedded ? "px-0 py-6" : "px-4 py-10"}
      />
    );
  }

  // Saved the moment it flips — no separate save button.
  async function toggleAutoLikeNewStores() {
    if (autoLikeBusy) {
      return;
    }
    setAutoLikeBusy(true);
    try {
      await saveAutoLikeNewStores(!autoLikeNewStores);
    } finally {
      setAutoLikeBusy(false);
    }
  }

  const now = new Date();
  const upcomingBySpaceId = new Map(
    listUpcomingApprovedGuestReservations(records, now).map(
      (row) => [row.spaceId, row] as const,
    ),
  );

  const favorites = sessionFavoriteIds
    .map((id) => patchedSpaces.find((space) => space.id === id))
    .filter((space): space is SpaceItem => Boolean(space));

  // 단골지수 → 최근 예약 → 최근 like → 가나다 (membership stays session-based,
  // so un-liked cards keep their slot until the next visit).
  const sortedFavorites = sortBookmarkSpacesByLoyalty(favorites, records, now);

  if (favorites.length === 0) {
    return (
      <div className={`bg-rsvd-surface ${embedded ? "px-0 py-6" : "px-4 py-10"}`}>
        <p className="text-sm text-rsvd-text-muted">{BOOKMARK_EMPTY_MESSAGE}</p>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col bg-rsvd-surface ${
        embedded
          ? "px-0 pb-0 pt-6"
          : "min-h-0 flex-1 px-4 pb-6 pt-4"
      }`}
    >
      <ul
        className="flex flex-col gap-10"
        aria-label="내 단골집"
      >
        {sortedFavorites.map((space) => {
        const recordForSpace =
          records.find((record) => record.spaceId === space.id) ?? null;
        const completed = hasCompletedReservation(recordForSpace);
        const inProgress = hasInProgressReservation(recordForSpace, now);
        const lockHint = !completed
          ? UNLIKE_LOCKED_HINT
          : inProgress
            ? UNLIKE_IN_PROGRESS_HINT
            : null;
        return (
          <li key={space.id}>
            <BookmarkSpaceCard
              space={space}
              loyaltyLabel={formatLoyaltyIndexInlineLabel(
                buildSpaceLoyaltyIndexDisplay(records, space.id),
              )}
              rankLabel={formatLoyaltyRankBadgeLabel(ranks[space.id])}
              lockHint={lockHint}
              reservationLine={formatBookmarkReservationLine(
                upcomingBySpaceId.get(space.id) ?? null,
              )}
            />
          </li>
        );
        })}
      </ul>
      <hr className="mt-10 border-0 border-t border-rsvd-border" />
      {/* Removed the section title; keeps the box at the same height. */}
      <div className="mt-[46px]">
        <div className="flex items-center gap-3 rounded-xl border border-rsvd-border bg-rsvd-bg px-4 py-3">
          <p className="shrink-0 text-sm font-medium text-rsvd-text">
            {AUTO_LIKE_NEW_STORES_LABEL}
          </p>
          <div className="ml-auto flex items-center justify-end gap-1.5">
            <span
              className={`text-[0.6875rem] leading-none ${
                autoLikeNewStores ? "text-rsvd-text-muted" : "text-rsvd-text"
              }`}
            >
              Off
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoLikeNewStores}
              aria-label={AUTO_LIKE_NEW_STORES_LABEL}
              disabled={autoLikeBusy}
              onClick={() => {
                void toggleAutoLikeNewStores();
              }}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                autoLikeNewStores ? "bg-rsvd-brand" : "bg-rsvd-border"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                  autoLikeNewStores ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
            <span
              className={`text-[0.6875rem] leading-none ${
                autoLikeNewStores ? "text-rsvd-text" : "text-rsvd-text-muted"
              }`}
            >
              On
            </span>
          </div>
        </div>
      </div>
      <p
        className={`px-0 text-left text-xs font-normal text-rsvd-text-muted ${
          embedded ? "pt-10 pb-0" : "mt-auto pb-[5px] pt-10"
        }`}
      >
        {BOOKMARK_UNLIKE_NOTE}
      </p>
    </div>
  );
}

function BookmarkSpaceCard({
  space,
  loyaltyLabel,
  rankLabel,
  lockHint,
  reservationLine,
}: {
  space: SpaceItem;
  loyaltyLabel: string;
  /** Small badge text like `2위`; null hides the badge. */
  rankLabel: string | null;
  /**
   * Non-null locks unlike: first-reservation rule, or reservation in progress.
   */
  lockHint: string | null;
  reservationLine: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { startChat } = useReservationChat();
  const detailHref = routes.spaceDetail(space.id);
  const isFavorite = Boolean(space.likedByCurrentUser);
  const unlikeLocked = isFavorite && lockHint !== null;
  const [busy, setBusy] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const blinkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (blinkTimerRef.current != null) {
        window.clearTimeout(blinkTimerRef.current);
      }
    };
  }, []);

  function openMessenger() {
    startChat({
      spaceId: space.id,
      spaceName: space.name,
      applicantNickname: user?.nickname ?? "",
      returnPath: routes.profile,
    });
    router.push(detailHref);
  }

  async function toggleFavorite() {
    if (!user || busy || unlikeLocked) {
      return;
    }
    const previous = space;
    const nextLiked = !isFavorite;
    patchSpaceLike(
      space.id,
      nextLiked
        ? {
            likedByCurrentUser: true,
            totalLikeCount: space.totalLikeCount + 1,
            lastLikedAt: new Date().toISOString(),
            recentReservers: [
              { id: user.id, imageUrl: user.avatarUrl || "" },
              ...space.recentReservers.filter((member) => member.id !== user.id),
            ],
          }
        : {
            likedByCurrentUser: false,
            totalLikeCount: Math.max(0, space.totalLikeCount - 1),
            recentReservers: space.recentReservers.filter(
              (member) => member.id !== user.id,
            ),
          },
    );
    setBusy(true);
    setBlinking(true);
    if (blinkTimerRef.current != null) {
      window.clearTimeout(blinkTimerRef.current);
    }
    blinkTimerRef.current = window.setTimeout(() => setBlinking(false), 850);

    try {
      const response = await fetch("/api/space-likes", {
        method: nextLiked ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ spaceId: space.id }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        space?: SpaceItem;
      };
      if (response.ok && data.ok && data.space) {
        replaceSpaceLike(data.space);
      } else {
        replaceSpaceLike(previous);
      }
    } catch {
      replaceSpaceLike(previous);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="flex min-w-0 items-baseline gap-2">
            <Link
              href={detailHref}
              className="min-w-0 break-words text-[1.0040625rem] font-medium text-rsvd-text"
              aria-label={`${space.name} 상세 보기`}
            >
              {space.name}
            </Link>
            <span className="shrink-0 text-[0.74375rem] leading-[1.4625] text-rsvd-text-muted">
              {loyaltyLabel}
            </span>
            {rankLabel ? (
              // 단골 배지: Peach accent + charcoal (brand badge pair, non-green).
              <span className="inline-flex shrink-0 -translate-y-[3px] items-center justify-center rounded-full bg-rsvd-accent px-[0.3375rem] py-[0.1125rem] text-[0.61875rem] font-medium leading-[1.2] text-rsvd-text">
                {rankLabel}
              </span>
            ) : null}
          </div>
          <p className="mt-[3px] truncate text-xs leading-[1.2] text-rsvd-text-muted">
            {reservationLine}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="inline-flex -translate-y-[4px] items-center gap-1 text-rsvd-text-muted">
            <button
              type="button"
              disabled={busy || unlikeLocked}
              onClick={() => {
                void toggleFavorite();
              }}
              title={unlikeLocked ? (lockHint ?? undefined) : undefined}
              aria-label={
                unlikeLocked
                  ? `${space.name} 단골집 해제 불가. ${lockHint ?? ""}`
                  : isFavorite
                    ? `${space.name} 단골집 해제`
                    : `${space.name} 단골집 저장`
              }
              aria-pressed={isFavorite}
              className={`inline-flex translate-x-[1px] translate-y-[3px] items-center justify-center ${LIKE_ICON_CLASS} ${
                blinking ? "rsvd-heart-blink-twice" : ""
              }`}
            >
              <HeartIcon
                filled={isFavorite}
                strokeWidth={isFavorite ? 1.5 : 2}
                nonScalingStroke={!isFavorite}
                className={`text-rsvd-danger ${LIKE_ICON_CLASS} ${
                  unlikeLocked ? "opacity-55" : ""
                }`}
              />
            </button>
            <span className="translate-y-[4px] text-[1.05rem] font-medium">
              {displayLikeCount(space.totalLikeCount)}
            </span>
          </div>
          {isFavorite ? (
            <button
              type="button"
              aria-label={`${space.name} 메신저 예약`}
              className="inline-flex h-[2.8875rem] w-[2.8875rem] shrink-0 translate-x-[3px] items-center justify-center rounded-full transition hover:bg-rsvd-tint"
              onClick={openMessenger}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandLogos.symbol}
                alt=""
                width={800}
                height={800}
                className="h-[2.0625rem] w-[2.0625rem]"
              />
            </button>
          ) : (
            // Keeps the row height (and the heart's right-edge shift) stable.
            <span
              aria-hidden="true"
              className="inline-flex h-[2.8875rem] w-0 shrink-0"
            />
          )}
        </div>
      </div>
    </article>
  );
}
