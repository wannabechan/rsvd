"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { HeartIcon } from "@/components/ui/heart-icon";
import { fetchGuestReservationRequestThreads } from "@/data/reservation-request-client";
import { normalizeInterestRegions } from "@/domain/interest-region";
import {
  hasCompletedReservation,
  UNLIKE_LOCKED_HINT,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";
import {
  BOOKMARK_EMPTY_MESSAGE,
  buildSpaceLoyaltyIndexDisplay,
  formatLoyaltyIndexInlineLabel,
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
};

/** 설정 → 북마크: 내 단골집 관리 (1열 카드 리스트). */
export function ProfileBookmarkPage({ spaces }: ProfileBookmarkPageProps) {
  const router = useRouter();
  const { user, isReady, isLoggedIn } = useAuth();
  const patchedSpaces = usePatchedSpaces(spaces);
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
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn && records !== null));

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
      const result = await fetchGuestReservationRequestThreads();
      if (!cancelled) {
        setRecords(result.ok ? result.requests : []);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn]);

  if (!isReady || !isLoggedIn || records === null) {
    return <ChromeBodyLoadingMessage />;
  }

  const favorites = sessionFavoriteIds
    .map((id) => patchedSpaces.find((space) => space.id === id))
    .filter((space): space is SpaceItem => Boolean(space));

  if (favorites.length === 0) {
    return (
      <div className="bg-rsvd-surface px-4 py-10">
        <p className="text-sm text-rsvd-text-muted">{BOOKMARK_EMPTY_MESSAGE}</p>
      </div>
    );
  }

  return (
    <ul
      className="flex flex-col gap-10 bg-rsvd-surface px-4 pb-10 pt-4"
      aria-label="내 단골집"
    >
      {favorites.map((space) => (
        <li key={space.id}>
          <BookmarkSpaceCard
            space={space}
            loyaltyLabel={formatLoyaltyIndexInlineLabel(
              buildSpaceLoyaltyIndexDisplay(records, space.id),
            )}
            canUnlike={records.some(
              (record) =>
                record.spaceId === space.id && hasCompletedReservation(record),
            )}
          />
        </li>
      ))}
    </ul>
  );
}

function BookmarkSpaceCard({
  space,
  loyaltyLabel,
  canUnlike,
}: {
  space: SpaceItem;
  loyaltyLabel: string;
  /** False until the first completed reservation — heart stays locked. */
  canUnlike: boolean;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { startChat } = useReservationChat();
  const detailHref = routes.spaceDetail(space.id);
  const isFavorite = Boolean(space.likedByCurrentUser);
  const unlikeLocked = isFavorite && !canUnlike;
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
      returnPath: routes.profileBookmark,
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
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <Link
            href={detailHref}
            className="min-w-0 truncate text-[1.18125rem] font-medium text-rsvd-text"
            title={space.name}
            aria-label={`${space.name} 상세 보기`}
          >
            {space.name}
          </Link>
          <span className="shrink-0 text-sm leading-[1.4625] text-rsvd-text-muted">
            {loyaltyLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="inline-flex -translate-y-[4px] items-center gap-1 text-rsvd-text-muted">
            <button
              type="button"
              disabled={busy || unlikeLocked}
              onClick={() => {
                void toggleFavorite();
              }}
              title={unlikeLocked ? UNLIKE_LOCKED_HINT : undefined}
              aria-label={
                unlikeLocked
                  ? `${space.name} 단골집 해제 불가. ${UNLIKE_LOCKED_HINT}`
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
