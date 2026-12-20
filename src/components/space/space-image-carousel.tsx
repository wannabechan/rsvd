"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  /** Custom bottom-right label (e.g. owner home `on` / `off` status). */
  bottomRightLabel?: string | null;
  /** Owner home hides the top-right phone control. */
  showPhone?: boolean;
  /** Empty-slide fill when no images (default tint). */
  emptyClassName?: string;
  /** Controls pinned to the top-left of the thumbnail (owner home actions). */
  topLeftActions?: ReactNode;
  /** Controls pinned to the bottom-left of the thumbnail. */
  bottomLeftActions?: ReactNode;
  /** Controls immediately left of the bottom-right badge (owner home sort). */
  bottomRightActions?: ReactNode;
  /** Controlled slide index (owner-home store carousel). */
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  /** Bottom-left/right slide arrows (owner-home store carousel). */
  onPrevSlide?: () => void;
  onNextSlide?: () => void;
  showPrevSlide?: boolean;
  showNextSlide?: boolean;
  /** Bottom pagination dots (default on; owner-home store carousel turns off). */
  showSlideDots?: boolean;
};

export function SpaceImageCarousel({
  images,
  spaceName,
  phoneHref,
  onPhoneClick,
  showHomeLink = true,
  reservedBadgeLabel = null,
  isNewBadge = false,
  bottomRightLabel = null,
  showPhone = true,
  emptyClassName = "bg-rsvd-tint",
  topLeftActions = null,
  bottomLeftActions = null,
  bottomRightActions = null,
  activeIndex: controlledIndex,
  onActiveIndexChange,
  onPrevSlide,
  onNextSlide,
  showPrevSlide = false,
  showNextSlide = false,
  showSlideDots = true,
}: SpaceImageCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  /** Slide index at gesture start — used to cap momentum to ±1 slide. */
  const gestureStartIndexRef = useRef<number | null>(null);
  /** First controlled mount jumps instantly so returning to a store does not bounce from 0. */
  const didInitialSyncRef = useRef(false);
  /** Target slide during programmatic smooth scroll (arrow buttons). */
  const programmaticTargetRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const bottomRightText =
    typeof bottomRightLabel === "string" ? bottomRightLabel.trim() : "";
  const reservedLabel =
    typeof reservedBadgeLabel === "string" ? reservedBadgeLabel.trim() : "";
  // Custom bottom-right label / reserved / new-store mark.
  const badgeLabel = bottomRightText || reservedLabel || (isNewBadge ? "new" : "");

  const slideIndexFromScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return 0;
    }
    const width = scroller.clientWidth || 1;
    const nextIndex = Math.round(scroller.scrollLeft / width);
    return Math.min(Math.max(nextIndex, 0), slides.length - 1);
  }, [slides.length]);

  const settleActiveIndex = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const width = scroller.clientWidth || 1;
    let nextIndex = slideIndexFromScroll();
    const programmaticTarget = programmaticTargetRef.current;
    if (programmaticTarget != null) {
      if (nextIndex === programmaticTarget) {
        programmaticTargetRef.current = null;
      }
      return;
    }
    const start = gestureStartIndexRef.current;
    // A light flick must not skip past the next/prev store (or image).
    if (start != null && Math.abs(nextIndex - start) > 1) {
      nextIndex = start + Math.sign(nextIndex - start);
      gestureStartIndexRef.current = null;
      scroller.scrollTo({ left: nextIndex * width, behavior: "smooth" });
    } else {
      gestureStartIndexRef.current = null;
    }
    if (nextIndex !== activeIndex) {
      setActiveIndex(nextIndex);
    }
  }, [activeIndex, setActiveIndex, slideIndexFromScroll]);

  const markGestureStart = useCallback(() => {
    programmaticTargetRef.current = null;
    gestureStartIndexRef.current = slideIndexFromScroll();
  }, [slideIndexFromScroll]);

  // Arrow-driven / initial controlled jump — skip when the swipe already landed there.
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
    const isInitialSync = !didInitialSyncRef.current;
    didInitialSyncRef.current = true;
    if (Math.round(scroller.scrollLeft / width) === target) {
      programmaticTargetRef.current = null;
      return;
    }
    // Arrow / external control — do not treat as a swipe gesture.
    gestureStartIndexRef.current = null;
    if (isInitialSync) {
      programmaticTargetRef.current = null;
      scroller.scrollTo({ left: target * width, behavior: "auto" });
    } else {
      programmaticTargetRef.current = target;
      scroller.scrollTo({ left: target * width, behavior: "smooth" });
    }
  }, [controlledIndex, slides.length]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }

    const clearSettleTimer = () => {
      if (settleTimerRef.current != null) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };

    const onScroll = () => {
      // Avoid mid-momentum index updates fighting the snap / parent state.
      clearSettleTimer();
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        settleActiveIndex();
      }, 90);
    };

    const onScrollEnd = () => {
      clearSettleTimer();
      settleActiveIndex();
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onScrollEnd);
    return () => {
      clearSettleTimer();
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onScrollEnd);
    };
  }, [settleActiveIndex]);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div
        ref={scrollerRef}
        onTouchStart={markGestureStart}
        onPointerDown={(event) => {
          // Touch is handled above; mouse/pen drag on desktop trackpads too.
          if (event.pointerType !== "touch") {
            markGestureStart();
          }
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((imageUrl, index) => (
          <div
            key={`${spaceName}-image-${images[index] ?? "empty"}-${index}`}
            className="w-full shrink-0 snap-center snap-always"
          >
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={`${spaceName} 이미지 ${index + 1}`}
                width={750}
                height={1000}
                sizes="(max-width: 480px) 100vw, 480px"
                className="aspect-[3/4] w-full object-cover"
                loading={index === 0 ? "eager" : "lazy"}
                decoding={index === 0 ? "sync" : "async"}
                fetchPriority={index === 0 ? "high" : "auto"}
                draggable={false}
              />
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

      {bottomLeftActions || bottomRightActions || badgeLabel ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center">{bottomLeftActions}</div>
          <div className="flex shrink-0 items-center gap-2">
            {bottomRightActions}
            {badgeLabel ? (
              <span className="shrink-0 text-[1.18125rem] font-medium leading-none text-rsvd-on-brand opacity-75 drop-shadow">
                {badgeLabel}
              </span>
            ) : null}
          </div>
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

      {showSlideDots && slides.length > 1 ? (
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
