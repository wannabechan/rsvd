"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { SpaceAddressCopy } from "@/components/space/space-address-copy";
import { SpaceLikerAvatar } from "@/components/space/space-liker-avatar";
import { SpaceMusicPlaylistOverlay } from "@/components/space/space-music-playlist-overlay";
import { HeartIcon } from "@/components/ui/heart-icon";
import {
  displayLikeCount,
  isNewSpaceForHomeFeed,
  SPACE_FIRST_REGULAR_CTA,
  SPACE_OWN_STORE_LABEL,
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
/**
 * Loved-feed row thumb: same 3:4 ratio as favorite-grid thumbs; fixed width
 * keeps the text column narrower than a full-bleed card.
 */
const SPACE_CARD_ROW_THUMB_CLASS =
  "relative block w-[5.75rem] shrink-0 overflow-hidden rounded-2xl";
const SPACE_CARD_ROW_META_LINE_CLASS =
  "mt-0 block w-full min-w-0 truncate text-left text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text";
const SPACE_CARD_ROW_TITLE_ROW_CLASS =
  "flex min-h-[1.75rem] min-w-0 items-center gap-2";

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
  /** Above-the-fold card: load thumbnail eagerly with high fetch priority. */
  priority?: boolean;
  /**
   * `grid` = 2-col home card (default).
   * `row` = one store per line (loved feed / search results).
   */
  variant?: "grid" | "row";
  /**
   * Home “내가 애정하는 단골집”: decorative spinning record on the thumb
   * when a music playlist is saved (no tap action, no provider logo).
   */
  showPlaylistRecord?: boolean;
};

export function SpaceCard({
  space,
  heartOutline = false,
  showMessenger = true,
  slotLabel = null,
  slotLabelBlink = false,
  showReservedMark = false,
  chatReturnPath,
  priority = false,
  variant = "grid",
  showPlaylistRecord = false,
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
  const isRow = variant === "row";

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
      width={750}
      height={1000}
      sizes={isRow ? "92px" : "(max-width: 480px) 50vw, 240px"}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className="aspect-[3/4] w-full object-cover"
    />
  ) : (
    <div aria-hidden="true" className="aspect-[3/4] w-full bg-rsvd-tint" />
  );

  const statusChipLabel = showReservedMark
    ? "reserved"
    : showNewMark
      ? "new"
      : null;
  // Grid cards keep the corner overlay; row (loved feed) uses a name-side chip.
  const cornerMark =
    !isRow && statusChipLabel ? (
      <span className="pointer-events-none absolute bottom-3 right-3 text-[1.18125rem] font-medium leading-none text-rsvd-on-brand opacity-75 drop-shadow">
        {statusChipLabel}
      </span>
    ) : null;
  const playlistRecord =
    showPlaylistRecord && space.musicPlaylist ? (
      <div className="pointer-events-none absolute bottom-2 left-2 z-[1]">
        <SpaceMusicPlaylistOverlay
          playlist={space.musicPlaylist}
          recordOnly
          showProviderLogo={false}
        />
      </div>
    ) : null;
  const statusChip =
    isRow && statusChipLabel ? (
      <span className="inline-flex shrink-0 items-center rounded-full bg-rsvd-accent px-1.5 py-[0.12rem] text-[0.61875rem] font-medium leading-none text-rsvd-text">
        {statusChipLabel}
      </span>
    ) : null;

  const titleRow = (
    <div
      className={isRow ? SPACE_CARD_ROW_TITLE_ROW_CLASS : SPACE_CARD_TITLE_ROW_CLASS}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <h2
          className={
            isRow
              ? "min-w-0 truncate text-[0.95rem] font-medium text-rsvd-text"
              : "min-w-0 flex-1 truncate text-[1.1221875rem] font-medium text-rsvd-text"
          }
          title={space.name}
        >
          {space.name}
        </h2>
        {statusChip}
      </div>
      {showMessenger ? (
        <button
          type="button"
          aria-label={`${space.name} 예약챗`}
          onClick={openReservationChat}
          className={
            isRow
              ? "inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-1.5 text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text underline underline-offset-2 transition hover:bg-rsvd-tint"
              : "inline-flex h-[2.625rem] shrink-0 items-center justify-center whitespace-nowrap rounded-full px-1.5 text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text underline underline-offset-2 transition hover:bg-rsvd-tint"
          }
        >
          예약챗
        </button>
      ) : (
        <span
          className={
            isRow
              ? "inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap px-1.5 text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text"
              : "inline-flex h-[2.625rem] shrink-0 items-center justify-center whitespace-nowrap px-1.5 text-[0.84rem] font-normal leading-[1.25rem] text-rsvd-text"
          }
        >
          {SPACE_OWN_STORE_LABEL}
        </span>
      )}
    </div>
  );

  const metaLineClass = isRow
    ? SPACE_CARD_ROW_META_LINE_CLASS
    : SPACE_CARD_META_LINE_CLASS;

  const addressOrSlot = slotText ? (
    <p
      title={slotText}
      className={`${metaLineClass} ${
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
      className={metaLineClass}
    />
  ) : (
    <span className={metaLineClass} aria-hidden="true">
      {"\u00A0"}
    </span>
  );

  const likersAndHeart = (
    <div
      className={`flex min-w-0 items-center justify-between gap-2 ${
        isRow ? "mt-[6px]" : "mt-auto pt-3"
      }`}
    >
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
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-[1.05rem] w-[1.05rem] shrink-0 rounded-full bg-rsvd-border"
          />
          <span className="min-w-0 truncate text-[0.72rem] text-rsvd-text-muted">
            {SPACE_FIRST_REGULAR_CTA}
          </span>
        </div>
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
  );

  if (isRow) {
    return (
      <article className="flex min-w-0 items-center gap-[15px]">
        <Link
          href={detailHref}
          className={SPACE_CARD_ROW_THUMB_CLASS}
          aria-label={`${space.name} 상세 보기`}
        >
          {thumbnailMedia}
          {cornerMark}
        </Link>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          {titleRow}
          <div className="min-w-0">{addressOrSlot}</div>
          {likersAndHeart}
        </div>
      </article>
    );
  }

  return (
    <article className="flex h-full min-w-0 flex-col">
      <Link
        href={detailHref}
        className="block shrink-0 pb-1"
        aria-label={`${space.name} 상세 보기`}
      >
        <div className="relative overflow-hidden rounded-2xl">
          {thumbnailMedia}
          {cornerMark}
          {playlistRecord}
        </div>
      </Link>

      <div className="mt-2">{titleRow}</div>

      <div className="mt-2 min-h-[1.25rem] min-w-0">{addressOrSlot}</div>
      {likersAndHeart}
    </article>
  );
}
