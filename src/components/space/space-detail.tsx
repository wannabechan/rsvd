"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { SpaceAddressCopy } from "@/components/space/space-address-copy";
import { SpaceHoursBox } from "@/components/space/space-hours-box";
import { SpaceHoursExtraBox } from "@/components/space/space-hours-extra-box";
import { SpaceImageCarousel } from "@/components/space/space-image-carousel";
import { SpaceMusicPlaylistOverlay } from "@/components/space/space-music-playlist-overlay";
import { SpaceNoticeText } from "@/components/space/space-notice-text";
import { SpaceLikerAvatar } from "@/components/space/space-liker-avatar";
import { HeartIcon } from "@/components/ui/heart-icon";
import { fetchGuestReservationRequestThreads } from "@/data/reservation-request-client";
import {
  buildSpaceGuestReservationHoursSummary,
  buildSpaceLoyaltyIndexLine,
  type SpaceGuestReservationHoursSummary,
} from "@/domain/space-reservation-summary";
import {
  canViewerRegisterSpaceLike,
  displayLikeCount,
  isNewSpaceForHomeFeed,
  OWNER_OWN_SPACE_LIKE_FEEDBACK_MS,
  OWNER_OWN_SPACE_LIKE_FEEDBACK_TEXT,
  SPACE_OWN_STORE_LABEL,
  toTelHref,
  type SpaceItem,
} from "@/domain/space";
import { saveAuthIntent } from "@/lib/auth-intent";
import { routes } from "@/lib/routes";
import {
  patchSpaceLike,
  replaceSpaceLike,
  usePatchedSpace,
} from "@/lib/space-like-state";

// Chat panel is heavy and only mounted after the user opens the messenger.
const ReservationChatPanel = dynamic(
  () =>
    import("@/components/reservation-chat/reservation-chat-panel").then(
      (mod) => mod.ReservationChatPanel,
    ),
  { ssr: false },
);

const DETAIL_LIKE_ICON_CLASS = "h-[1.875rem] w-[1.875rem]";
const MAX_DETAIL_RESERVER_AVATARS = 7;

type SpaceDetailProps = {
  space: SpaceItem;
};

export function SpaceDetail({ space }: SpaceDetailProps) {
  const router = useRouter();
  const { user, isLoggedIn, isReady } = useAuth();
  const { activeChat, startChat, setDetailSpace, patchActiveChat } =
    useReservationChat();
  const patchedSpace = usePatchedSpace(space);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteBlinking, setFavoriteBlinking] = useState(false);
  const [ownerLikeFeedbackVisible, setOwnerLikeFeedbackVisible] =
    useState(false);
  const ownerLikeFeedbackTimerRef = useRef<number | null>(null);
  const [reservationHoursSummary, setReservationHoursSummary] =
    useState<SpaceGuestReservationHoursSummary | null>(null);
  const [loyaltyIndexLine, setLoyaltyIndexLine] = useState<string | null>(null);
  const phoneHref = toTelHref(patchedSpace.contact);
  const recentReservers = patchedSpace.recentReservers.slice(
    0,
    MAX_DETAIL_RESERVER_AVATARS,
  );
  const canRegisterLike = canViewerRegisterSpaceLike(patchedSpace);
  const isOwnerOwnSpace = Boolean(patchedSpace.viewerOwnsSpace);
  const isFavorite = Boolean(patchedSpace.likedByCurrentUser) && canRegisterLike;
  // Logged-out: filled tease. Owner-of-space: same outline as non-liked.
  const showFilledHeart = (!isLoggedIn && canRegisterLike) || isFavorite;
  const showMessenger =
    canRegisterLike &&
    !patchedSpace.viewerStaffsSpace &&
    !patchedSpace.viewerSupervisesSpace;
  const ownerViewingRequest = Boolean(
    activeChat?.asOwner && activeChat.spaceId === patchedSpace.id,
  );
  const isChatOpen = Boolean(
    isLoggedIn &&
      activeChat?.spaceId === patchedSpace.id &&
      (showMessenger || ownerViewingRequest),
  );

  // Chat header follows the store's current name (renames made after the chat opened).
  useEffect(() => {
    if (
      activeChat &&
      activeChat.spaceId === patchedSpace.id &&
      patchedSpace.name.trim() &&
      activeChat.spaceName !== patchedSpace.name
    ) {
      patchActiveChat({ spaceName: patchedSpace.name });
    }
  }, [activeChat, patchedSpace.id, patchedSpace.name, patchActiveChat]);

  useEffect(() => {
    return () => {
      if (ownerLikeFeedbackTimerRef.current != null) {
        window.clearTimeout(ownerLikeFeedbackTimerRef.current);
      }
    };
  }, []);

  function showOwnerOwnSpaceLikeFeedback() {
    if (ownerLikeFeedbackTimerRef.current != null) {
      window.clearTimeout(ownerLikeFeedbackTimerRef.current);
    }
    setOwnerLikeFeedbackVisible(true);
    ownerLikeFeedbackTimerRef.current = window.setTimeout(() => {
      setOwnerLikeFeedbackVisible(false);
      ownerLikeFeedbackTimerRef.current = null;
    }, OWNER_OWN_SPACE_LIKE_FEEDBACK_MS);
  }

  useEffect(() => {
    if (!showMessenger && !ownerViewingRequest) {
      setDetailSpace(null);
      return;
    }
    setDetailSpace({ spaceId: patchedSpace.id, spaceName: patchedSpace.name });
    return () => {
      setDetailSpace(null);
    };
  }, [
    patchedSpace.id,
    patchedSpace.name,
    setDetailSpace,
    showMessenger,
    ownerViewingRequest,
  ]);

  useEffect(() => {
    if (!isReady || !isLoggedIn) {
      setReservationHoursSummary(null);
      setLoyaltyIndexLine(null);
      return;
    }
    let cancelled = false;

    async function loadUpcomingForSpace() {
      const result = await fetchGuestReservationRequestThreads({
        view: "summary",
        spaceId: patchedSpace.id,
      });
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setReservationHoursSummary(null);
        setLoyaltyIndexLine(null);
        return;
      }
      setReservationHoursSummary(
        buildSpaceGuestReservationHoursSummary(
          result.requests,
          patchedSpace.id,
        ),
      );
      // Owner viewing their own space has no guest loyalty index.
      if (patchedSpace.viewerOwnsSpace) {
        setLoyaltyIndexLine(null);
        return;
      }
      setLoyaltyIndexLine(
        buildSpaceLoyaltyIndexLine(
          result.requests,
          patchedSpace.id,
          patchedSpace.name,
        ),
      );
    }

    void loadUpcomingForSpace();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, patchedSpace.id, patchedSpace.name, patchedSpace.viewerOwnsSpace]);

  if (!isReady) {
    return <ChromeBodyLoadingMessage />;
  }

  if (isChatOpen) {
    return (
      <div className="absolute inset-0 flex min-h-0 flex-col overflow-hidden">
        <ReservationChatPanel space={space} />
      </div>
    );
  }

  function openMessenger() {
    if (!showMessenger) {
      return;
    }
    if (!isLoggedIn) {
      saveAuthIntent({
        type: "open-chat",
        spaceId: patchedSpace.id,
        spaceName: patchedSpace.name,
      });
      router.push(routes.login);
      return;
    }
    startChat({
      spaceId: patchedSpace.id,
      spaceName: patchedSpace.name,
      applicantNickname: user?.nickname ?? "",
    });
  }

  function openPhone() {
    if (!isLoggedIn) {
      router.push(routes.login);
      return;
    }
    if (phoneHref) {
      window.location.href = phoneHref;
    }
  }

  async function saveFavorite() {
    if (!isLoggedIn || !user || favoriteBusy || isFavorite || !canRegisterLike) {
      return;
    }

    const previousSpace = patchedSpace;
    patchSpaceLike(patchedSpace.id, {
      likedByCurrentUser: true,
      totalLikeCount: patchedSpace.totalLikeCount + 1,
      lastLikedAt: new Date().toISOString(),
      recentReservers: [
        { id: user.id, imageUrl: user.avatarUrl || "" },
        ...patchedSpace.recentReservers.filter((member) => member.id !== user.id),
      ],
    });
    setFavoriteBusy(true);
    setFavoriteBlinking(true);
    window.setTimeout(() => setFavoriteBlinking(false), 1100);

    try {
      const response = await fetch("/api/space-likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ spaceId: patchedSpace.id }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        space?: SpaceItem;
      };
      if (response.ok && data.ok && data.space) {
        replaceSpaceLike(data.space);
      } else {
        replaceSpaceLike(previousSpace);
      }
    } catch {
      replaceSpaceLike(previousSpace);
    } finally {
      setFavoriteBusy(false);
    }
  }

  return (
    <article className="px-4 pb-10 pt-4">
      <SpaceImageCarousel
        images={patchedSpace.images}
        spaceName={patchedSpace.name}
        phoneHref={phoneHref}
        onPhoneClick={!isLoggedIn ? openPhone : undefined}
        showHomeLink={isLoggedIn}
        reservedBadgeLabel={reservationHoursSummary?.reservedLabel ?? null}
        isNewBadge={isNewSpaceForHomeFeed(patchedSpace.createdAt)}
        showPhone
        bottomLeftActions={
          patchedSpace.musicPlaylist ? (
            <SpaceMusicPlaylistOverlay playlist={patchedSpace.musicPlaylist} />
          ) : null
        }
      />

      <div className="mt-4 flex items-center justify-between gap-3">
        <h1 className="min-w-0 flex-1 text-[1.18125rem] font-medium break-words text-rsvd-text">
          {patchedSpace.name}
        </h1>
        <div
          className={`flex shrink-0 items-center gap-1 ${
            showMessenger ? "" : "justify-end"
          }`}
        >
          <div className="inline-flex min-h-[1.875rem] -translate-y-[4px] items-center gap-1 text-rsvd-text-muted">
            {ownerLikeFeedbackVisible ? (
              <p
                className="text-sm leading-relaxed text-rsvd-text"
                role="status"
                aria-live="polite"
              >
                {OWNER_OWN_SPACE_LIKE_FEEDBACK_TEXT}
              </p>
            ) : (
              <>
                <button
                  type="button"
                  disabled={
                    isLoggedIn &&
                    !isOwnerOwnSpace &&
                    (favoriteBusy || isFavorite || !canRegisterLike)
                  }
                  onClick={() => {
                    if (isOwnerOwnSpace) {
                      showOwnerOwnSpaceLikeFeedback();
                      return;
                    }
                    if (!canRegisterLike) {
                      return;
                    }
                    if (!isLoggedIn) {
                      router.push(routes.login);
                      return;
                    }
                    void saveFavorite();
                  }}
                  aria-label={
                    isOwnerOwnSpace
                      ? `${patchedSpace.name} 사장님 매장`
                      : !canRegisterLike
                        ? `${patchedSpace.name} 단골집 저장 불가`
                        : isFavorite
                          ? `${patchedSpace.name} 단골집 저장됨`
                          : `${patchedSpace.name} 단골집 저장`
                  }
                  className={`inline-flex translate-x-[1px] translate-y-[3px] items-center justify-center ${DETAIL_LIKE_ICON_CLASS} ${
                    favoriteBlinking ? "rsvd-heart-blink" : ""
                  }`}
                >
                  <HeartIcon
                    filled={showFilledHeart}
                    strokeWidth={showFilledHeart ? 1.5 : 2}
                    nonScalingStroke={!showFilledHeart}
                    className={`text-rsvd-danger ${DETAIL_LIKE_ICON_CLASS}`}
                  />
                </button>
                <span className="translate-y-[4px] text-[1.05rem] font-medium">
                  {displayLikeCount(patchedSpace.totalLikeCount)}
                </span>
              </>
            )}
          </div>
          {showMessenger ? (
            <button
              type="button"
              aria-label={`${patchedSpace.name} 예약챗`}
              className="-translate-y-[1px] inline-flex h-[3.320625rem] shrink-0 items-center justify-center whitespace-nowrap rounded-full px-[0.575rem] text-[0.966rem] font-normal leading-[1.4375rem] text-rsvd-text underline underline-offset-2 transition hover:bg-rsvd-tint"
              onClick={openMessenger}
            >
              예약챗
            </button>
          ) : (
            <span className="-translate-y-[1px] inline-flex h-[3.320625rem] shrink-0 items-center justify-center whitespace-nowrap px-[0.575rem] text-[0.966rem] font-normal leading-[1.4375rem] text-rsvd-text">
              {SPACE_OWN_STORE_LABEL}
            </span>
          )}
        </div>
      </div>

      {patchedSpace.notice.trim().length > 0 ? (
        <section
          className="mt-4 rounded-xl bg-[#F3F3F3] px-4 py-3"
          aria-label="매장 공지사항"
        >
          <SpaceNoticeText
            text={patchedSpace.notice}
            className="text-sm leading-[1.4625] text-rsvd-text-muted"
          />
        </section>
      ) : null}

      <SpaceHoursBox lines={patchedSpace.weeklyHoursLines} />
      {reservationHoursSummary ? (
        <SpaceHoursExtraBox
          aria-label="예약 현황"
          dangerFirstLine
          lines={[
            reservationHoursSummary.upcomingLine,
            reservationHoursSummary.lastVisitLine,
            reservationHoursSummary.reservationCountLine,
            reservationHoursSummary.loyaltyIndexLine,
          ]}
        />
      ) : loyaltyIndexLine ? (
        <SpaceHoursExtraBox
          aria-label="단골지수"
          lines={[loyaltyIndexLine]}
        />
      ) : null}

      <SpaceAddressCopy
        spaceId={patchedSpace.id}
        name={patchedSpace.name}
        address={patchedSpace.address}
        className="mt-[22px] text-[0.84rem] font-bold break-words text-rsvd-text"
      />

      <div
        className="mt-5 flex min-w-0 flex-wrap items-center gap-1.5"
        aria-label="단골 사용자"
      >
        {recentReservers.map((reserver) => (
          <SpaceLikerAvatar
            key={reserver.id}
            reserver={reserver}
            className="h-7 w-7 ring-1 ring-rsvd-border"
          />
        ))}
      </div>
    </article>
  );
}
