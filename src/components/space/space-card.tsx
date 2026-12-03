"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { SpaceAddressCopy } from "@/components/space/space-address-copy";
import { SpaceLikerAvatar } from "@/components/space/space-liker-avatar";
import { HeartIcon } from "@/components/ui/heart-icon";
import {
  displayLikeCount,
  isNewSpaceForHomeFeed,
  type SpaceItem,
} from "@/domain/space";
import { saveAuthIntent } from "@/lib/auth-intent";
import { routes } from "@/lib/routes";

const LIKE_ICON_SIZE_CLASS = "h-[1.05rem] w-[1.05rem]";
const MAX_RESERVER_AVATARS = 7;
/**
 * Address / reservation-slot meta: one truncated line, shared metrics so
 * neighboring cards keep title→meta→footer rows aligned in the 2-col grid.
 */
const SPACE_CARD_META_LINE_CLASS =
  "mt-0 block h-[1.25rem] w-full min-w-0 truncate text-left text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text";
/** Title row matches messenger tap target even when the CTA is hidden. */
const SPACE_CARD_TITLE_ROW_CLASS =
  "flex min-h-[2.625rem] min-w-0 items-center gap-2";

type SpaceCardProps = {
  space: SpaceItem;
  /** Outline-only heart (e.g. feed below my favorites). Default filled. */
  heartOutline?: boolean;
  /** Messenger CTA — hidden for non-liked feed cards. Default shown. */
  showMessenger?: boolean;
  /** Replaces the address line (e.g. upcoming reservation slot). */
  slotLabel?: string | null;
  /** Blink the slot label (within 2 days of the reservation). */
  slotLabelBlink?: boolean;
  /**
   * Thumbnail bottom-right “reserved” mark (no D-day) for booked favorites.
   */
  showReservedMark?: boolean;
  /** Header back target after opening messenger from this card. */
  chatReturnPath?: string;
};

export function SpaceCard({
  space,
  heartOutline = false,
  showMessenger = true,
  slotLabel = null,
  slotLabelBlink = false,
  showReservedMark = false,
  chatReturnPath,
}: SpaceCardProps) {
  const router = useRouter();
  const { user, isLoggedIn, isReady } = useAuth();
  const { startChat } = useReservationChat();
  const detailHref = routes.spaceDetail(space.id);
  // Public images are ordered hero → menu → other; list uses hero only.
  const thumbnail = space.images[0] ?? "";
  const recentReservers = space.recentReservers.slice(0, MAX_RESERVER_AVATARS);
  // New stores show "new" unless a reserved mark already claims the corner.
  const showNewMark =
    !showReservedMark && isNewSpaceForHomeFeed(space.createdAt);
  const slotText = typeof slotLabel === "string" ? slotLabel.trim() : "";

  function openReservationChat() {
    if (!showMessenger || !isReady) {
      return;
    }
    if (!isLoggedIn) {
      saveAuthIntent({
        type: "open-chat",
        spaceId: space.id,
        spaceName: space.name,
      });
      router.push(routes.login);
      return;
    }

    startChat({
      spaceId: space.id,
      spaceName: space.name,
      applicantNickname: user?.nickname ?? "",
      ...(chatReturnPath?.trim()
        ? { returnPath: chatReturnPath.trim() }
        : {}),
    });
    router.push(detailHref);
  }

  const thumbnailMedia = thumbnail ? (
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
  );

  return (
    <article className="flex h-full min-w-0 flex-col">
      <Link
        href={detailHref}
        className="block shrink-0 pb-1"
        aria-label={`${space.name} 상세 보기`}
      >
        <div className="relative overflow-hidden rounded-2xl">
          {thumbnailMedia}
          {showReservedMark ? (
            <span className="pointer-events-none absolute bottom-3 right-3 text-[1.18125rem] font-medium leading-none text-rsvd-on-brand opacity-75 drop-shadow">
              reserved
            </span>
          ) : showNewMark ? (
            <span className="pointer-events-none absolute bottom-3 right-3 text-[1.18125rem] font-medium leading-none text-rsvd-on-brand opacity-75 drop-shadow">
              new
            </span>
          ) : null}
        </div>
      </Link>

      <div className={`mt-2 ${SPACE_CARD_TITLE_ROW_CLASS}`}>
        <h2
          className="min-w-0 flex-1 truncate text-[1.1221875rem] font-medium text-rsvd-text"
          title={space.name}
        >
          {space.name}
        </h2>
        {showMessenger ? (
          <button
            type="button"
            aria-label={`${space.name} 메신저 예약`}
            onClick={openReservationChat}
            className="inline-flex h-[2.625rem] w-[2.625rem] shrink-0 translate-x-[3px] items-center justify-center rounded-full transition hover:bg-rsvd-tint"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/img/rsvd_logo_symbol.png"
              alt=""
              width={800}
              height={800}
              className="h-[1.875rem] w-[1.875rem]"
            />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-[2.625rem] w-[2.625rem] shrink-0 translate-x-[3px]"
          />
        )}
      </div>

      <div className="mt-2 min-h-[1.25rem] min-w-0">
        {slotText ? (
          <p
            title={slotText}
            className={`${SPACE_CARD_META_LINE_CLASS} ${
              slotLabelBlink ? "rsvd-status-blink text-rsvd-danger" : ""
            }`}
          >
            {slotText}
          </p>
        ) : space.address.trim() ? (
          <SpaceAddressCopy
            spaceId={space.id}
            name={space.name}
            address={space.address}
            className={SPACE_CARD_META_LINE_CLASS}
          />
        ) : (
          <span className={SPACE_CARD_META_LINE_CLASS} aria-hidden="true">
            {"\u00A0"}
          </span>
        )}
      </div>

      <div className="mt-auto flex min-w-0 items-center justify-between gap-2 pt-3">
        {recentReservers.length > 0 ? (
          <div className="flex min-w-0 items-center" aria-label="단골 사용자">
            {recentReservers.map((reserver, index) => (
              <SpaceLikerAvatar
                key={reserver.id}
                reserver={reserver}
                className="h-[1.05rem] w-[1.05rem] ring-1 ring-rsvd-surface"
                textClassName="text-[0.5rem]"
                style={{ marginLeft: index === 0 ? 0 : -4 }}
              />
            ))}
          </div>
        ) : (
          <span aria-hidden="true" className="min-w-0" />
        )}
        <div className="inline-flex shrink-0 -translate-y-[2px] items-center gap-0.5 text-rsvd-text-muted">
          <span
            className={`inline-flex translate-y-[1px] items-center justify-center ${LIKE_ICON_SIZE_CLASS}`}
          >
            <HeartIcon
              filled={!heartOutline}
              strokeWidth={heartOutline ? 1 : 1.5}
              nonScalingStroke={heartOutline}
              className={`text-rsvd-danger ${LIKE_ICON_SIZE_CLASS}`}
            />
          </span>
          <span className="translate-y-[2px] text-[0.72rem]">
            {displayLikeCount(space.totalLikeCount)}
          </span>
        </div>
      </div>
    </article>
  );
}
