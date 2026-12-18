"use client";

import type {
  OwnerPlaylistLink,
  OwnerPlaylistProvider,
} from "@/domain/owner-playlist";
import { brandLogos } from "@/lib/brand-assets";

const RECORD_CONTROL =
  "pointer-events-auto inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow";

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

type SpaceMusicPlaylistOverlayProps = {
  playlist: OwnerPlaylistLink;
  /**
   * Owner home: record opens the save modal.
   * Detail page: omit so both record and provider badge open the playlist URL.
   */
  onRecordClick?: () => void;
};

/** Thumbnail bottom-left: spinning record + provider wordmark. */
export function SpaceMusicPlaylistOverlay({
  playlist,
  onRecordClick,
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

  return (
    <div className="flex items-center gap-1.5">
      {onRecordClick ? (
        <button
          type="button"
          aria-label="playlist"
          onClick={onRecordClick}
          className={RECORD_CONTROL}
        >
          {recordGlyph}
        </button>
      ) : (
        <a
          href={playlist.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="플레이리스트 열기"
          className={RECORD_CONTROL}
        >
          {recordGlyph}
        </a>
      )}
      <a
        href={playlist.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${playlist.provider} 플레이리스트 열기`}
        className="pointer-events-auto inline-flex -translate-x-[5px] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
      >
        {providerGlyph}
      </a>
    </div>
  );
}
