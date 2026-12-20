"use client";

import type { ReactNode } from "react";
import type {
  OwnerPlaylistLink,
  OwnerPlaylistProvider,
} from "@/domain/owner-playlist";
import { brandLogos } from "@/lib/brand-assets";

const RECORD_CONTROL =
  "inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow";

function playlistProviderLogo(provider: OwnerPlaylistProvider): string {
  if (provider === "youtube") {
    return brandLogos.logoYoutube;
  }
  if (provider === "melon") {
    return brandLogos.logoMelon;
  }
  return brandLogos.logoSpotify;
}

function MaskSymbol({
  src,
  className,
}: {
  src: string;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`bg-rsvd-on-brand ${className}`}
      style={{
        WebkitMaskImage: `url(${src})`,
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        WebkitMaskSize: "contain",
        maskImage: `url(${src})`,
        maskRepeat: "no-repeat",
        maskPosition: "center",
        maskSize: "contain",
      }}
    />
  );
}

const PROVIDER_CONTROL =
  "pointer-events-auto inline-flex -translate-x-[5px] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow";

type SpaceMusicPlaylistOverlayProps = {
  playlist: OwnerPlaylistLink;
  /**
   * Owner home: record and provider logo both open the save modal.
   * Detail: omit → both open the playlist URL (music app).
   */
  onPlaylistClick?: () => void;
  /** Home “내가 애정하는 단골집”: record only, no tap action. */
  recordOnly?: boolean;
  /** When false, hide the provider wordmark (home favorites). Default true. */
  showProviderLogo?: boolean;
};

/** Thumbnail bottom-left: spinning record (+ optional provider wordmark). */
export function SpaceMusicPlaylistOverlay({
  playlist,
  onPlaylistClick,
  recordOnly = false,
  showProviderLogo = true,
}: SpaceMusicPlaylistOverlayProps) {
  const recordGlyph = (
    <MaskSymbol
      src={brandLogos.symbolPlaylist}
      className="owner-home-playlist-spin h-[2.375rem] w-[2.375rem]"
    />
  );

  const providerGlyph = (
    <MaskSymbol
      src={playlistProviderLogo(playlist.provider)}
      className="h-[2.31rem] w-[5.775rem]"
    />
  );

  let recordNode: ReactNode;
  if (recordOnly) {
    recordNode = (
      <span className={`pointer-events-none ${RECORD_CONTROL}`} aria-hidden="true">
        {recordGlyph}
      </span>
    );
  } else if (onPlaylistClick) {
    recordNode = (
      <button
        type="button"
        aria-label="플레이리스트 설정"
        onClick={onPlaylistClick}
        className={`pointer-events-auto ${RECORD_CONTROL}`}
      >
        {recordGlyph}
      </button>
    );
  } else {
    recordNode = (
      <a
        href={playlist.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="플레이리스트 열기"
        className={`pointer-events-auto ${RECORD_CONTROL}`}
      >
        {recordGlyph}
      </a>
    );
  }

  let providerNode: ReactNode = null;
  if (showProviderLogo && !recordOnly) {
    if (onPlaylistClick) {
      providerNode = (
        <button
          type="button"
          aria-label="플레이리스트 설정"
          onClick={onPlaylistClick}
          className={PROVIDER_CONTROL}
        >
          {providerGlyph}
        </button>
      );
    } else {
      providerNode = (
        <a
          href={playlist.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${playlist.provider} 플레이리스트 열기`}
          className={PROVIDER_CONTROL}
        >
          {providerGlyph}
        </a>
      );
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      {recordNode}
      {providerNode}
    </div>
  );
}
