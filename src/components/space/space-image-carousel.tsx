"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { brandLogos } from "@/lib/brand-assets";
import { routes } from "@/lib/routes";

type SpaceImageCarouselProps = {
  images: string[];
  spaceName: string;
  phoneHref: string;
  onPhoneClick?: () => void;
  showFavorite?: boolean;
  favoriteSelected?: boolean;
  favoriteDisabled?: boolean;
  favoriteBlinking?: boolean;
  onFavoriteClick?: () => void;
  /** Detail page shows ←; owner home omits it. */
  showBackLink?: boolean;
  /** Owner home hides the top-right phone control. */
  showPhone?: boolean;
  /** Empty-slide fill when no images (default tint). */
  emptyClassName?: string;
  /**
   * When there are no images, center the main logo (owner draft thumbnail).
   * Colored to match the phone control (`rsvd-on-brand`).
   */
  emptyLogo?: boolean;
};

export function SpaceImageCarousel({
  images,
  spaceName,
  phoneHref,
  onPhoneClick,
  showFavorite = false,
  favoriteSelected = false,
  favoriteDisabled = false,
  favoriteBlinking = false,
  onFavoriteClick,
  showBackLink = true,
  showPhone = true,
  emptyClassName = "bg-rsvd-tint",
  emptyLogo = false,
}: SpaceImageCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const slides = images.length > 0 ? images : [""];
  const showOverlay = showBackLink || showFavorite || showPhone;

  const syncActiveIndex = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const width = scroller.clientWidth || 1;
    const nextIndex = Math.round(scroller.scrollLeft / width);
    setActiveIndex(Math.min(Math.max(nextIndex, 0), slides.length - 1));
  }, [slides.length]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    syncActiveIndex();
    scroller.addEventListener("scroll", syncActiveIndex, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", syncActiveIndex);
    };
  }, [syncActiveIndex]);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div
        ref={scrollerRef}
        className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((imageUrl, index) => (
          <div key={`${spaceName}-image-${index}`} className="w-full shrink-0 snap-center">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={`${spaceName} 이미지 ${index + 1}`}
                className="aspect-[3/4] w-full object-cover"
                draggable={false}
              />
            ) : emptyLogo ? (
              <div
                className={`relative flex aspect-[3/4] w-full items-center justify-center ${emptyClassName}`}
                aria-hidden="true"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brandLogos.main}
                  alt=""
                  width={800}
                  height={320}
                  className="w-1/3 opacity-75 brightness-0 invert"
                  draggable={false}
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                className={`aspect-[3/4] w-full ${emptyClassName}`}
              />
            )}
          </div>
        ))}
      </div>

      {showOverlay ? (
        <div
          className={`pointer-events-none absolute inset-x-0 top-3 flex h-10 items-center px-3 ${
            showBackLink ? "justify-between" : "justify-end"
          }`}
        >
          {showBackLink ? (
            <Link
              href={routes.spaceList}
              aria-label="공간 리스트로 돌아가기"
              className="pointer-events-auto inline-flex h-[2.25rem] w-[2.25rem] items-center justify-center text-[1.9125rem] font-thin leading-none text-rsvd-on-brand opacity-75 drop-shadow"
            >
              ←
            </Link>
          ) : null}

          <div className="pointer-events-auto flex items-center gap-1">
            {showFavorite ? (
              <button
                type="button"
                disabled={favoriteDisabled}
                onClick={onFavoriteClick}
                aria-label={
                  favoriteSelected ? `${spaceName} 단골 매장 저장됨` : `${spaceName} 단골 매장 저장`
                }
                className={`inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand drop-shadow ${
                  favoriteDisabled ? "opacity-75" : "opacity-75"
                } ${favoriteBlinking ? "rsvd-heart-blink" : ""}`}
              >
                <FavoriteIcon selected={favoriteSelected} />
              </button>
            ) : null}

            {showPhone ? (
              onPhoneClick ? (
                <button
                  type="button"
                  onClick={onPhoneClick}
                  aria-label={`${spaceName} 로그인 후 전화하기`}
                  className="inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
                >
                  <PhoneIcon />
                </button>
              ) : phoneHref ? (
                <a
                  href={phoneHref}
                  aria-label={`${spaceName}에 전화하기`}
                  className="inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
                >
                  <PhoneIcon />
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label="연락처 없음"
                  className="inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center text-rsvd-on-brand/50"
                >
                  <PhoneIcon />
                </button>
              )
            ) : null}
          </div>
        </div>
      ) : null}

      {slides.length > 1 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
          {slides.map((_, index) => (
            <span
              key={`${spaceName}-dot-${index}`}
              className={`h-1.5 w-1.5 rounded-full ${
                index === activeIndex ? "bg-rsvd-on-brand" : "bg-rsvd-on-brand/45"
              }`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[2.375rem] w-[2.375rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8.2 4.5h3.6l1.6 3.8-2.1 1.3a8.5 8.5 0 0 0 3.9 3.9l1.3-2.1 3.8 1.6v3.6c0 .7-.6 1.3-1.3 1.3A11.8 11.8 0 0 1 6.9 5.8c0-.7.6-1.3 1.3-1.3z" />
    </svg>
  );
}

function FavoriteIcon({ selected }: { selected: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[2.244375rem] w-[2.244375rem] -translate-y-[1px]"
      fill={selected ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20.5s-6.9-4.35-6.9-9.45c0-2.55 2.1-4.55 4.65-4.55 1.45 0 2.75.7 3.55 1.8.8-1.1 2.1-1.8 3.55-1.8 2.55 0 4.65 2 4.65 4.55 0 5.1-6.9 9.45-6.9 9.45z" />
    </svg>
  );
}
