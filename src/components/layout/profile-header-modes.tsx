"use client";

import type { AnimationEvent, CSSProperties } from "react";
import { brandLogos } from "@/lib/brand-assets";
import {
  HEADER_SYMBOL_HEIGHT,
  HEADER_SYMBOL_NUDGE_Y,
} from "@/lib/header-logo-layout";
import {
  DEFAULT_PROFILE_HEADER_MODE,
  OWNER_PAGE_MODE_LABEL,
  PROFILE_HEADER_MODE_LABEL,
  type OwnerPageMode,
  type ProfileHeaderMode,
} from "@/domain/profile-header-modes";

/** Profile mode icons are 90% of the space-detail header symbol size. */
export const PROFILE_MODE_ICON_SCALE = 0.9;
export const PROFILE_MODE_ICON_HEIGHT = `calc(${HEADER_SYMBOL_HEIGHT} * ${PROFILE_MODE_ICON_SCALE})`;
export const PROFILE_MODE_ICON_GAP = "19px";
const PROFILE_MODE_ICON_NUDGE_Y = `calc(${HEADER_SYMBOL_NUDGE_Y} * ${PROFILE_MODE_ICON_SCALE})`;

/** Enter/exit choreography timings (keep in sync with site-header timeouts). */
export const PROFILE_OWNER_PRIMARY_MS = 300;
export const PROFILE_OWNER_SUB_MS = 340;
/** Per-icon stagger: enter L→R from manager; exit R→L into manager. */
export const PROFILE_OWNER_SUB_STAGGER_MS = 55;

/** Full expand/collapse duration including last-icon stagger + small settle buffer. */
export function profileOwnerSubChoreographyMs(modeCount: number): number {
  return (
    PROFILE_OWNER_SUB_MS + modeCount * PROFILE_OWNER_SUB_STAGGER_MS + 40
  );
}

export type ProfileOwnerAnim =
  | "idle"
  | "to-owner-1"
  | "to-owner-2"
  | "to-profile-1"
  | "to-profile-2";

const MODE_ICON: Record<ProfileHeaderMode, string> = {
  symbol: brandLogos.symbol,
  // Profile 2nd button (after 예약챗): open mark — not the calendar glyph.
  calendar: brandLogos.symbolOpen,
  setting: brandLogos.symbolSetting,
  lock: brandLogos.symbolLock,
  manager: brandLogos.symbolManager,
  admin: brandLogos.symbolAdmin,
};

const OWNER_MODE_ICON: Record<OwnerPageMode, string> = {
  home: brandLogos.symbolStore,
  edit: brandLogos.symbolEdit,
  // 영업시간설정 uses the calendar mark.
  open: brandLogos.symbolCalendar,
  exception: brandLogos.symbolException,
};

type ProfileHeaderModesProps = {
  modes: readonly ProfileHeaderMode[];
  selected: ProfileHeaderMode;
  onSelect: (mode: ProfileHeaderMode) => void;
  ownerChrome?: boolean;
  ownerModes?: readonly OwnerPageMode[];
  ownerSelected?: OwnerPageMode;
  onOwnerSelect?: (mode: OwnerPageMode) => void;
  anim?: ProfileOwnerAnim;
  /** Fires once when the last sub-icon expand animation finishes. */
  onOwnerExpandSettled?: () => void;
};

export function ProfileHeaderModes({
  modes,
  selected,
  onSelect,
  ownerChrome = false,
  ownerModes = [],
  ownerSelected,
  onOwnerSelect,
  anim = "idle",
  onOwnerExpandSettled,
}: ProfileHeaderModesProps) {
  const active = modes.includes(selected)
    ? selected
    : DEFAULT_PROFILE_HEADER_MODE;

  const showPrimaryRow =
    !ownerChrome || anim === "to-owner-1" || anim === "to-profile-2";
  const showOwnerRow =
    ownerChrome || anim === "to-owner-2" || anim === "to-profile-1";
  const primaryLeaving = anim === "to-owner-1";
  const primaryEntering = anim === "to-profile-2";
  const ownerExpanding = anim === "to-owner-2";
  const ownerCollapsing = anim === "to-profile-1";
  const lastOwnerIndex = ownerModes.length - 1;

  return (
    <div className="relative flex h-10 min-w-0 items-center overflow-visible">
      {showPrimaryRow ? (
        <div
          className={`flex h-10 items-center ${
            primaryLeaving
              ? "profile-modes-primary-out"
              : primaryEntering
                ? "profile-modes-primary-in"
                : ""
          }`}
          style={{ gap: PROFILE_MODE_ICON_GAP }}
          role="tablist"
          aria-label="프로필 모드"
          aria-hidden={ownerChrome && !primaryEntering}
        >
          {modes.map((mode) => {
            const isSelected = !ownerChrome && mode === active;
            return (
              <ModeButton
                key={mode}
                label={PROFILE_HEADER_MODE_LABEL[mode]}
                src={MODE_ICON[mode]}
                selected={isSelected}
                disabled={primaryLeaving}
                onClick={() => {
                  onSelect(mode);
                }}
              />
            );
          })}
        </div>
      ) : null}

      {showOwnerRow ? (
        <div
          className={`flex h-10 items-center ${
            showPrimaryRow ? "absolute inset-y-0 left-0" : ""
          }`}
          style={{ gap: PROFILE_MODE_ICON_GAP }}
          role="tablist"
          aria-label="사장님페이지 모드"
        >
          <ModeButton
            label={PROFILE_HEADER_MODE_LABEL.manager}
            src={brandLogos.symbolManager}
            selected={false}
            faded
            disabled
            className={
              ownerExpanding
                ? "profile-modes-sub-in"
                : ownerCollapsing
                  ? "profile-modes-sub-out"
                  : ""
            }
            style={{
              // Enter: anchor first. Exit: last, after sub-icons fold in.
              animationDelay: ownerCollapsing
                ? `${ownerModes.length * PROFILE_OWNER_SUB_STAGGER_MS}ms`
                : "0ms",
            }}
            onClick={() => {}}
          />
          {ownerModes.map((mode, index) => {
            const isSelected = mode === ownerSelected;
            // Enter: cascade right from manager. Exit: reverse — rightmost first.
            const stagger = ownerCollapsing
              ? (ownerModes.length - 1 - index) * PROFILE_OWNER_SUB_STAGGER_MS
              : (index + 1) * PROFILE_OWNER_SUB_STAGGER_MS;
            const isLastExpandIcon = ownerExpanding && index === lastOwnerIndex;
            return (
              <ModeButton
                key={mode}
                label={OWNER_PAGE_MODE_LABEL[mode]}
                src={OWNER_MODE_ICON[mode]}
                selected={isSelected}
                faded={false}
                disabled={ownerCollapsing}
                className={
                  ownerExpanding
                    ? "profile-modes-sub-in"
                    : ownerCollapsing
                      ? "profile-modes-sub-out"
                      : ""
                }
                style={{ animationDelay: `${stagger}ms` }}
                onAnimationEnd={
                  isLastExpandIcon
                    ? (event) => {
                        if (event.animationName !== "profile-modes-sub-in") {
                          return;
                        }
                        onOwnerExpandSettled?.();
                      }
                    : undefined
                }
                onClick={() => {
                  onOwnerSelect?.(mode);
                }}
              />
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ModeButton({
  label,
  src,
  selected,
  faded = false,
  disabled,
  onClick,
  onAnimationEnd,
  className = "",
  style,
}: {
  label: string;
  src: string;
  selected: boolean;
  faded?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onAnimationEnd?: (event: AnimationEvent<HTMLButtonElement>) => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      onAnimationEnd={onAnimationEnd}
      className={`relative inline-flex h-10 shrink-0 items-center justify-center ${className}`}
      style={{ width: PROFILE_MODE_ICON_HEIGHT, ...style }}
    >
      {selected ? (
        <span
          className="pointer-events-none absolute top-0 left-1/2 z-10 h-[5px] w-[5px] -translate-x-1/2 rounded-full bg-rsvd-brand"
          aria-hidden="true"
        />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={800}
        height={800}
        className={`absolute top-1/2 left-1/2 w-auto transition-opacity ${
          faded ? "opacity-40" : "opacity-100"
        }`}
        style={{
          height: PROFILE_MODE_ICON_HEIGHT,
          transform: `translate(-50%, calc(-50% + ${PROFILE_MODE_ICON_NUDGE_Y}))`,
        }}
        aria-hidden="true"
      />
    </button>
  );
}
