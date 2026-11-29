"use client";

import { useEffect, useState, type CSSProperties } from "react";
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

/** Profile mode icons are 80% of the space-detail header symbol size. */
const PROFILE_MODE_ICON_SCALE = 0.8;
const PROFILE_MODE_ICON_HEIGHT = `calc(${HEADER_SYMBOL_HEIGHT} * ${PROFILE_MODE_ICON_SCALE})`;
const PROFILE_MODE_ICON_GAP = `calc(19px * ${PROFILE_MODE_ICON_SCALE})`;
const PROFILE_MODE_ICON_NUDGE_Y = `calc(${HEADER_SYMBOL_NUDGE_Y} * ${PROFILE_MODE_ICON_SCALE})`;
const PROFILE_MODE_STRIDE = `calc(${PROFILE_MODE_ICON_HEIGHT} + ${PROFILE_MODE_ICON_GAP})`;

const SLIDE_MS = 380;
const HOLD_MS = 90;
const SUBS_MS = 340;

export type OwnerChromeAnim = "off" | "enter" | "on" | "exit";

type Phase =
  | "profile"
  | "enter-slide"
  | "enter-hold"
  | "enter-subs"
  | "owner"
  | "exit-subs"
  | "exit-hold"
  | "exit-slide";

const MODE_ICON: Record<ProfileHeaderMode, string> = {
  symbol: brandLogos.symbol,
  calendar: brandLogos.symbolCalendar,
  setting: brandLogos.symbolSetting,
  lock: brandLogos.symbolLock,
  manager: brandLogos.symbolManager,
  admin: brandLogos.symbolAdmin,
};

const OWNER_MODE_ICON: Record<OwnerPageMode, string> = {
  edit: brandLogos.symbolEdit,
  open: brandLogos.symbolOpen,
  exception: brandLogos.symbolException,
};

type ProfileHeaderModesProps = {
  modes: readonly ProfileHeaderMode[];
  selected: ProfileHeaderMode;
  onSelect: (mode: ProfileHeaderMode) => void;
  ownerAnim?: OwnerChromeAnim;
  ownerModes?: readonly OwnerPageMode[];
  ownerSelected?: OwnerPageMode;
  onOwnerSelect?: (mode: OwnerPageMode) => void;
  onOwnerAnimComplete?: (anim: "enter" | "exit") => void;
};

export function ProfileHeaderModes({
  modes,
  selected,
  onSelect,
  ownerAnim = "off",
  ownerModes = [],
  ownerSelected,
  onOwnerSelect,
  onOwnerAnimComplete,
}: ProfileHeaderModesProps) {
  const active = modes.includes(selected)
    ? selected
    : DEFAULT_PROFILE_HEADER_MODE;
  const managerIndex = Math.max(0, modes.indexOf("manager"));
  const [phase, setPhase] = useState<Phase>(() =>
    ownerAnim === "on" ? "owner" : "profile",
  );
  const [shifted, setShifted] = useState(ownerAnim === "on");
  const [subsOpen, setSubsOpen] = useState(ownerAnim === "on");

  useEffect(() => {
    if (ownerAnim === "off") {
      setPhase("profile");
      setShifted(false);
      setSubsOpen(false);
      return;
    }
    if (ownerAnim === "on") {
      setPhase("owner");
      setShifted(true);
      setSubsOpen(true);
      return;
    }

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (ownerAnim === "enter") {
      if (reduceMotion) {
        setPhase("owner");
        setShifted(true);
        setSubsOpen(true);
        onOwnerAnimComplete?.("enter");
        return;
      }

      setPhase("enter-slide");
      setSubsOpen(false);
      const start = window.requestAnimationFrame(() => {
        setShifted(true);
      });
      const t1 = window.setTimeout(() => {
        // Snap manager to the first slot after the slide (collapse leading icons).
        setPhase("enter-hold");
        setShifted(false);
      }, SLIDE_MS);
      const t2 = window.setTimeout(() => {
        setPhase("enter-subs");
        setSubsOpen(true);
      }, SLIDE_MS + HOLD_MS);
      const t3 = window.setTimeout(() => {
        setPhase("owner");
        onOwnerAnimComplete?.("enter");
      }, SLIDE_MS + HOLD_MS + SUBS_MS);
      return () => {
        window.cancelAnimationFrame(start);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      };
    }

    if (ownerAnim === "exit") {
      if (reduceMotion) {
        setPhase("profile");
        setShifted(false);
        setSubsOpen(false);
        onOwnerAnimComplete?.("exit");
        return;
      }

      setPhase("exit-subs");
      setSubsOpen(false);
      const t1 = window.setTimeout(() => setPhase("exit-hold"), SUBS_MS);
      const t2 = window.setTimeout(() => {
        // Restore leading icons off-canvas, then slide them back in.
        setShifted(true);
        setPhase("exit-slide");
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            setShifted(false);
          });
        });
      }, SUBS_MS + HOLD_MS);
      const t3 = window.setTimeout(() => {
        setPhase("profile");
        onOwnerAnimComplete?.("exit");
      }, SUBS_MS + HOLD_MS + SLIDE_MS);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      };
    }
  }, [ownerAnim, onOwnerAnimComplete]);

  const collapseLeading =
    phase === "enter-hold" ||
    phase === "enter-subs" ||
    phase === "owner" ||
    phase === "exit-subs" ||
    phase === "exit-hold";
  const managerFaded =
    phase === "enter-hold" ||
    phase === "enter-subs" ||
    phase === "owner" ||
    phase === "exit-subs" ||
    phase === "exit-hold" ||
    phase === "enter-slide";
  const slideTransition =
    phase === "enter-slide" || phase === "exit-slide"
      ? `transform ${SLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : "none";
  const animating = ownerAnim === "enter" || ownerAnim === "exit";
  const ownerStripMax = `calc(${ownerModes.length} * ${PROFILE_MODE_ICON_HEIGHT} + ${Math.max(ownerModes.length - 1, 0)} * ${PROFILE_MODE_ICON_GAP})`;

  return (
    <div
      className="flex h-10 min-w-0 items-center overflow-hidden"
      role="tablist"
      aria-label="프로필 모드"
    >
      <div
        className="flex h-10 shrink-0 items-center will-change-transform"
        style={{
          gap: PROFILE_MODE_ICON_GAP,
          transform: shifted
            ? `translateX(calc(-1 * ${PROFILE_MODE_STRIDE} * ${managerIndex}))`
            : "translateX(0)",
          transition: slideTransition,
        }}
      >
        {modes.map((mode, index) => {
          const isManager = mode === "manager";
          const isLeading = index < managerIndex;
          const collapsed = collapseLeading && isLeading;
          const isSelected =
            phase === "profile" && !shifted && mode === active;
          let opacity = 1;
          if (collapsed) {
            opacity = 0;
          } else if (isManager && managerFaded && phase !== "enter-slide") {
            opacity = 0.4;
          } else if (isLeading && (phase === "enter-slide" || shifted)) {
            opacity = phase === "enter-slide" ? 0 : collapsed ? 0 : 1;
          }
          if (isLeading && phase === "enter-slide") {
            opacity = 0;
          }
          if (isLeading && phase === "exit-slide") {
            opacity = 1;
          }

          return (
            <ModeButton
              key={mode}
              label={PROFILE_HEADER_MODE_LABEL[mode]}
              src={MODE_ICON[mode]}
              selected={isSelected}
              opacity={opacity}
              widthCollapsed={collapsed}
              disabled={animating || (Boolean(shifted) && !isManager)}
              onClick={() => {
                if (animating) {
                  return;
                }
                onSelect(mode);
              }}
            />
          );
        })}
      </div>

      <div
        className="flex h-10 shrink-0 items-center overflow-hidden"
        style={{
          gap: PROFILE_MODE_ICON_GAP,
          marginLeft: subsOpen ? PROFILE_MODE_ICON_GAP : 0,
          maxWidth: subsOpen ? ownerStripMax : "0px",
          opacity: subsOpen ? 1 : 0,
          transition:
            phase === "enter-subs" || phase === "exit-subs"
              ? `max-width ${SUBS_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${SUBS_MS}ms ease, margin-left ${SUBS_MS}ms ease`
              : "none",
        }}
        aria-hidden={!subsOpen}
      >
        {ownerModes.map((mode, index) => {
          const isSelected =
            (phase === "owner" || phase === "enter-subs") &&
            mode === ownerSelected;
          const stagger = index * 55;
          return (
            <ModeButton
              key={mode}
              label={OWNER_PAGE_MODE_LABEL[mode]}
              src={OWNER_MODE_ICON[mode]}
              selected={isSelected}
              opacity={subsOpen ? 1 : 0}
              style={{
                transitionDelay:
                  phase === "enter-subs"
                    ? `${stagger}ms`
                    : phase === "exit-subs"
                      ? `${(ownerModes.length - 1 - index) * 55}ms`
                      : "0ms",
              }}
              disabled={animating}
              onClick={() => {
                if (animating) {
                  return;
                }
                onOwnerSelect?.(mode);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function ModeButton({
  label,
  src,
  selected,
  opacity = 1,
  widthCollapsed = false,
  disabled = false,
  style,
  onClick,
}: {
  label: string;
  src: string;
  selected: boolean;
  opacity?: number;
  widthCollapsed?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="relative inline-flex h-10 shrink-0 items-center justify-center overflow-hidden"
      style={{
        width: widthCollapsed ? 0 : PROFILE_MODE_ICON_HEIGHT,
        margin: 0,
        padding: 0,
        opacity,
        transition: "opacity 280ms ease, width 280ms ease",
        ...style,
      }}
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
        className="absolute top-1/2 left-1/2 w-auto"
        style={{
          height: PROFILE_MODE_ICON_HEIGHT,
          transform: `translate(-50%, calc(-50% + ${PROFILE_MODE_ICON_NUDGE_Y}))`,
          minWidth: PROFILE_MODE_ICON_HEIGHT,
        }}
        aria-hidden="true"
      />
    </button>
  );
}
