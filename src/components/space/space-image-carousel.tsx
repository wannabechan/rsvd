"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { brandLogos } from "@/lib/brand-assets";
import { routes } from "@/lib/routes";

type SpaceImageCarouselProps = {
  images: string[];
  spaceName: string;
  phoneHref: string;
  onPhoneClick?: () => void;
  /**
   * Detail page: home control left of the phone icon (same style).
   * Owner home omits it.
   */
  showHomeLink?: boolean;
  /**
   * Bottom-right reserved countdown (e.g. `reserved (D-3)`).
   * Same color/opacity as overlay icons; store-name font size/weight.
   */
  reservedBadgeLabel?: string | null;
  /** "new" mark (bottom-right, reserved's font) when no reserved label. */
  isNewBadge?: boolean;
  /** Owner home hides the top-right phone control. */
  showPhone?: boolean;
  /** Empty-slide fill when no images (default tint). */
  emptyClassName?: string;
  /**
   * When there are no images, center the main logo (owner draft thumbnail).
   * Colored to match the phone control (`rsvd-on-brand`).
   */
  emptyLogo?: boolean;
  /** Controls pinned to the top-left of the thumbnail (owner home actions). */
  topLeftActions?: ReactNode;
  /** Controlled slide index (owner-home store carousel). */
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  /** Bottom-left/right slide arrows (owner-home store carousel). */
  onPrevSlide?: () => void;
  onNextSlide?: () => void;
  showPrevSlide?: boolean;
  showNextSlide?: boolean;
};

export function SpaceImageCarousel({
  images,
  spaceName,
  phoneHref,
  onPhoneClick,
  showHomeLink = true,
  reservedBadgeLabel = null,
  isNewBadge = false,
  showPhone = true,
  emptyClassName = "bg-rsvd-tint",
  emptyLogo = false,
  topLeftActions = null,
  activeIndex: controlledIndex,
  onActiveIndexChange,
  onPrevSlide,
  onNextSlide,
  showPrevSlide = false,
  showNextSlide = false,
}: SpaceImageCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [internalIndex, setInternalIndex] = useState(0);
  const slides = images.length > 0 ? images : [""];
  const activeIndex = controlledIndex ?? internalIndex;
  const setActiveIndex = useCallback(
    (nextIndex: number) => {
      if (onActiveIndexChange) {
        onActiveIndexChange(nextIndex);
      } else {
        setInternalIndex(nextIndex);
      }
    },
    [onActiveIndexChange],
  );
  const showOverlay = showHomeLink || showPhone;
  const reservedLabel =
    typeof reservedBadgeLabel === "string" ? reservedBadgeLabel.trim() : "";
  // New-store mark; reserved wins when both apply.
  const badgeLabel = reservedLabel || (isNewBadge ? "new" : "");

  const syncActiveIndex = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const width = scroller.clientWidth || 1;
    const nextIndex = Math.round(scroller.scrollLeft / width);
    const clamped = Math.min(Math.max(nextIndex, 0), slides.length - 1);
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  }, [activeIndex, setActiveIndex, slides.length]);

  // Arrow-driven jump (controlled) — skip when the swipe already landed there.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || controlledIndex == null) {
      return;
    }
    const width = scroller.clientWidth || 1;
    const target = Math.min(
      Math.max(controlledIndex, 0),
      slides.length - 1,
    );
    if (Math.round(scroller.scrollLeft / width) === target) {
      return;
    }
    scroller.scrollTo({ left: target * width, behavior: "smooth" });
  }, [controlledIndex, slides.length]);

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
          <div key={`${spaceName}-image-${images[index] ?? "empty"}-${index}`} className="w-full shrink-0 snap-center">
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
            showHomeLink ? "justify-between" : "justify-end"
          }`}
        >
          {showHomeLink ? (
            <Link
              href={routes.spaceList}
              aria-label="홈으로 이동"
              className="pointer-events-auto inline-flex h-[2.375rem] w-[2.375rem] -translate-y-[1px] items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
            >
              <HomeIcon />
            </Link>
          ) : null}

          <div className="pointer-events-auto flex items-center gap-1">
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

      {topLeftActions ? (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex h-10 items-center justify-between">
          {topLeftActions}
        </div>
      ) : null}

      {badgeLabel ? (
        <div className="pointer-events-none absolute bottom-3 right-3">
          <span className="text-[1.18125rem] font-medium leading-none text-rsvd-on-brand opacity-75 drop-shadow">
            {badgeLabel}
          </span>
        </div>
      ) : null}

      {(onPrevSlide || onNextSlide ? showPrevSlide : false) ? (
        <button
          type="button"
          aria-label="이전 매장"
          onClick={onPrevSlide}
          className="absolute top-1/2 left-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
        >
          <ChevronIcon direction="left" />
        </button>
      ) : null}
      {(onPrevSlide || onNextSlide ? showNextSlide : false) ? (
        <button
          type="button"
          aria-label="다음 매장"
          onClick={onNextSlide}
          className="absolute top-1/2 right-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
        >
          <ChevronIcon direction="right" />
        </button>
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

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  // Same full-arrow glyph as the header back arrow (shaft + head).
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {direction === "left" ? (
        <>
          <path d="M19 12H5" />
          <path d="M12 5l-7 7 7 7" />
        </>
      ) : (
        <>
          <path d="M5 12h14" />
          <path d="M12 5l7 7-7 7" />
        </>
      )}
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      // Same hit/width as phone; 3px shorter vertically, stroke width unchanged.
      className="h-[calc(2.375rem-3px)] w-[2.375rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4.5 10.5 12 4.5l7.5 6" />
      <path d="M6.5 9.75V19a.75.75 0 0 0 .75.75h3.5V14.5h2.5V19.75h3.5A.75.75 0 0 0 17.5 19V9.75" />
    </svg>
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
