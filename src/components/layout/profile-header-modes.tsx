"use client";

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
const PROFILE_MODE_ICON_GAP = `calc(19px * ${PROFILE_MODE_ICON_SCALE} - 3px)`;
const PROFILE_MODE_ICON_NUDGE_Y = `calc(${HEADER_SYMBOL_NUDGE_Y} * ${PROFILE_MODE_ICON_SCALE})`;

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
  /** When true, primary modes are faded and owner sub-modes are shown. */
  ownerChrome?: boolean;
  ownerModes?: readonly OwnerPageMode[];
  ownerSelected?: OwnerPageMode;
  onOwnerSelect?: (mode: OwnerPageMode) => void;
};

export function ProfileHeaderModes({
  modes,
  selected,
  onSelect,
  ownerChrome = false,
  ownerModes = [],
  ownerSelected,
  onOwnerSelect,
}: ProfileHeaderModesProps) {
  const active = modes.includes(selected)
    ? selected
    : DEFAULT_PROFILE_HEADER_MODE;

  return (
    <div
      className="flex h-10 min-w-0 items-center"
      style={{ gap: PROFILE_MODE_ICON_GAP }}
      role="tablist"
      aria-label="프로필 모드"
    >
      {modes.map((mode) => {
        const isSelected = !ownerChrome && mode === active;
        return (
          <ModeButton
            key={mode}
            label={PROFILE_HEADER_MODE_LABEL[mode]}
            src={MODE_ICON[mode]}
            selected={isSelected}
            faded={ownerChrome}
            onClick={() => {
              onSelect(mode);
            }}
          />
        );
      })}
      {ownerChrome
        ? ownerModes.map((mode) => {
            const isSelected = mode === ownerSelected;
            return (
              <ModeButton
                key={mode}
                label={OWNER_PAGE_MODE_LABEL[mode]}
                src={OWNER_MODE_ICON[mode]}
                selected={isSelected}
                faded={false}
                onClick={() => {
                  onOwnerSelect?.(mode);
                }}
              />
            );
          })
        : null}
    </div>
  );
}

function ModeButton({
  label,
  src,
  selected,
  faded,
  onClick,
}: {
  label: string;
  src: string;
  selected: boolean;
  faded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={label}
      onClick={onClick}
      className="relative inline-flex h-10 shrink-0 items-center justify-center"
      style={{ width: PROFILE_MODE_ICON_HEIGHT }}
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
