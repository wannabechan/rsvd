"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationChatPanel } from "@/components/reservation-chat/reservation-chat-panel";
import { SpaceAddressCopy } from "@/components/space/space-address-copy";
import { SpaceHoursBox } from "@/components/space/space-hours-box";
import { SpaceImageCarousel } from "@/components/space/space-image-carousel";
import { SpaceNoticeText } from "@/components/space/space-notice-text";
import { sampleAvatarForUserId } from "@/data/spaces";
import { displayLikeCount, toTelHref, type SpaceItem } from "@/domain/space";
import { saveAuthIntent } from "@/lib/auth-intent";
import { brandLogos } from "@/lib/brand-assets";
import { routes } from "@/lib/routes";
import {
  patchSpaceLike,
  replaceSpaceLike,
  usePatchedSpace,
} from "@/lib/space-like-state";

const DETAIL_LIKE_ICON_CLASS = "h-[1.875rem] w-[1.875rem]";
const MAX_DETAIL_RESERVER_AVATARS = 7;

type SpaceDetailProps = {
  space: SpaceItem;
};

export function SpaceDetail({ space }: SpaceDetailProps) {
  const router = useRouter();
  const { user, isLoggedIn, isReady } = useAuth();
  const { activeChat, startChat, setDetailSpace } = useReservationChat();
  const patchedSpace = usePatchedSpace(space);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteBlinking, setFavoriteBlinking] = useState(false);
  const phoneHref = toTelHref(patchedSpace.contact);
  const recentReservers = patchedSpace.recentReservers.slice(
    0,
    MAX_DETAIL_RESERVER_AVATARS,
  );
  const isFavorite = Boolean(patchedSpace.likedByCurrentUser);
  const isChatOpen = Boolean(isLoggedIn && activeChat?.spaceId === patchedSpace.id);

  useEffect(() => {
    setDetailSpace({ spaceId: patchedSpace.id, spaceName: patchedSpace.name });
    return () => {
      setDetailSpace(null);
    };
  }, [patchedSpace.id, patchedSpace.name, setDetailSpace]);

  if (!isReady) {
    return (
      <div className="px-4 py-10">
        <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
      </div>
    );
  }

  if (isChatOpen) {
    return <ReservationChatPanel space={space} />;
  }

  function openMessenger() {
    if (!isLoggedIn) {
      saveAuthIntent({
        type: "open-chat",
        spaceId: patchedSpace.id,
        spaceName: patchedSpace.name,
      });
      router.push(routes.login);
      return;
    }
    startChat({ spaceId: patchedSpace.id, spaceName: patchedSpace.name });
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
    if (!isLoggedIn || !user || favoriteBusy || isFavorite) {
      return;
    }

    const previousSpace = patchedSpace;
    const imageUrl = user.avatarUrl || sampleAvatarForUserId(user.id);
    patchSpaceLike(patchedSpace.id, {
      likedByCurrentUser: true,
      totalLikeCount: patchedSpace.totalLikeCount + 1,
      lastLikedAt: new Date().toISOString(),
      recentReservers: [
        { id: user.id, imageUrl },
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
        showFavorite={isLoggedIn}
        favoriteSelected={isFavorite}
        favoriteDisabled={favoriteBusy || isFavorite}
        favoriteBlinking={favoriteBlinking}
        onFavoriteClick={() => {
          void saveFavorite();
        }}
        onPhoneClick={!isLoggedIn ? openPhone : undefined}
        showBackLink={isLoggedIn}
        showPhone
      />

      <div className="mt-4 flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-[1.18125rem] font-medium break-words text-rsvd-text">
          {patchedSpace.name}
        </h1>
        <div className="flex shrink-0 items-center gap-1">
          <div className="inline-flex -translate-y-[4px] items-center gap-1 text-rsvd-text-muted">
            <span
              className={`inline-flex translate-y-[2px] items-center justify-center ${DETAIL_LIKE_ICON_CLASS}`}
            >
              <HeartIcon />
            </span>
            <span className="translate-y-[4px] text-[1.05rem] font-medium">
              {displayLikeCount(patchedSpace.totalLikeCount)}
            </span>
          </div>
          <button
            type="button"
            aria-label={`${patchedSpace.name} 메신저 예약`}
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

      <SpaceHoursBox lines={patchedSpace.weeklyHoursLines} />

      <SpaceAddressCopy
        spaceId={patchedSpace.id}
        name={patchedSpace.name}
        address={patchedSpace.address}
        className="mt-[22px] text-[0.84rem] font-bold break-words text-rsvd-text"
      />

      <section className="mt-5" aria-label="매장 공지사항">
        <SpaceNoticeText
          text={patchedSpace.notice}
          className="text-sm leading-[1.4625] text-rsvd-text-muted"
        />
      </section>

      <div
        className="mt-5 flex min-w-0 flex-wrap items-center gap-1.5"
        aria-label="단골 사용자"
      >
        {recentReservers.map((reserver) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={reserver.id}
            src={reserver.imageUrl}
            alt=""
            className="h-7 w-7 rounded-full object-cover ring-1 ring-rsvd-border"
          />
        ))}
      </div>
    </article>
  );
}

function HeartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`block shrink-0 fill-rsvd-danger text-rsvd-danger ${DETAIL_LIKE_ICON_CLASS}`}
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20.5s-6.9-4.35-6.9-9.45c0-2.55 2.1-4.55 4.65-4.55 1.45 0 2.75.7 3.55 1.8.8-1.1 2.1-1.8 3.55-1.8 2.55 0 4.65 2 4.65 4.55 0 5.1-6.9 9.45-6.9 9.45z" />
    </svg>
  );
}
