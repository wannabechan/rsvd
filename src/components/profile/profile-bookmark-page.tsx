"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { HeartIcon } from "@/components/ui/heart-icon";
import { fetchGuestReservationRequestThreads } from "@/data/reservation-request-client";
import { normalizeInterestRegions } from "@/domain/interest-region";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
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

  const favorites = sortMyLikedSpacesForHome(
    patchedSpaces.filter(
      (space) =>
        space.likedByCurrentUser && canViewerRegisterSpaceLike(space),
    ),
    {},
    normalizeInterestRegions(user?.interestRegions),
  );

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
          />
        </li>
      ))}
    </ul>
  );
}

function BookmarkSpaceCard({
  space,
  loyaltyLabel,
}: {
  space: SpaceItem;
  loyaltyLabel: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { startChat } = useReservationChat();
  const detailHref = routes.spaceDetail(space.id);
  const thumbnail = space.images[0] ?? "";

  function openMessenger() {
    startChat({
      spaceId: space.id,
      spaceName: space.name,
      applicantNickname: user?.nickname ?? "",
      returnPath: routes.profileBookmark,
    });
    router.push(detailHref);
  }

  return (
    <article>
      <Link
        href={detailHref}
        className="block overflow-hidden rounded-2xl"
        aria-label={`${space.name} 상세 보기`}
      >
        {thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnail}
            alt={space.name}
            loading="lazy"
            decoding="async"
            className="aspect-[3/4] w-full object-cover"
          />
        ) : (
          <div aria-hidden="true" className="aspect-[3/4] w-full bg-rsvd-tint" />
        )}
      </Link>

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h2
            className="min-w-0 truncate text-[1.18125rem] font-medium text-rsvd-text"
            title={space.name}
          >
            {space.name}
          </h2>
          <span className="shrink-0 text-sm leading-[1.4625] text-rsvd-text-muted">
            {loyaltyLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div
            className="inline-flex -translate-y-[4px] items-center gap-1 text-rsvd-text-muted"
            aria-label={`${space.name} 단골 ${displayLikeCount(space.totalLikeCount)}명`}
          >
            <span
              className={`inline-flex translate-x-[1px] translate-y-[3px] items-center justify-center ${LIKE_ICON_CLASS}`}
            >
              <HeartIcon
                filled
                strokeWidth={1.5}
                className={`text-rsvd-danger ${LIKE_ICON_CLASS}`}
              />
            </span>
            <span className="translate-y-[4px] text-[1.05rem] font-medium">
              {displayLikeCount(space.totalLikeCount)}
            </span>
          </div>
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
        </div>
      </div>
    </article>
  );
}
