"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { useChromeBodyNav } from "@/components/layout/chrome-body-nav-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { SpaceHoursBox } from "@/components/space/space-hours-box";
import { SpaceImageCarousel } from "@/components/space/space-image-carousel";
import { SpaceNoticeText } from "@/components/space/space-notice-text";
import { SpaceLikerAvatar } from "@/components/space/space-liker-avatar";
import { HeartIcon } from "@/components/ui/heart-icon";
import {
  createEmptyWeekSchedule,
  formatSpaceAddress,
  formatWeeklyHoursLines,
  isOwnerSpaceInfoComplete,
  normalizeNoticesText,
  type AdminSpace,
} from "@/domain/admin-space";
import {
  displayLikeCount,
  spaceRegularsToAvatarStack,
  type SpaceRegularMember,
  type SpaceReserver,
} from "@/domain/space";
import {
  OWNER_PAGE_MODE_LABEL,
  type OwnerPageMode,
} from "@/domain/profile-header-modes";
import { brandLogos } from "@/lib/brand-assets";
import { ownerPathForMode, routes } from "@/lib/routes";

const DETAIL_LIKE_ICON_CLASS = "h-[1.875rem] w-[1.875rem]";
const MAX_DETAIL_RESERVER_AVATARS = 7;

type OwnerHomeView = {
  complete: boolean;
  name: string;
  address: string;
  notice: string;
  images: string[];
  contact: string;
  likeCount: number;
  weeklyHoursLines: string[];
  recentReservers: SpaceReserver[];
};

/** Thumbnail top-left actions (수정 always; 영업시간·예외일 once info is complete). */
const OWNER_HOME_ACTIONS: ReadonlyArray<{
  mode: Exclude<OwnerPageMode, "home">;
  icon: string;
  requiresComplete: boolean;
}> = [
  { mode: "edit", icon: brandLogos.symbolEdit, requiresComplete: false },
  { mode: "open", icon: brandLogos.symbolCalendar, requiresComplete: true },
  { mode: "exception", icon: brandLogos.symbolException, requiresComplete: true },
];

/** Same box as the detail-page phone control. */
const OWNER_HOME_CONTROL =
  "pointer-events-auto inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center";

/** Glyph tone matches the phone control: on-brand white at 75% with the same shadow. */
const OWNER_HOME_PHONE_TONE = `${OWNER_HOME_CONTROL} text-rsvd-on-brand opacity-75 drop-shadow`;

/** Faint disc so the white glyph stays readable on the photo. */
const OWNER_HOME_ACTION_CLASS = `${OWNER_HOME_CONTROL} rounded-full bg-rsvd-surface/25 backdrop-blur-sm`;

/** White glyph; near-white fills (clock hands) become transparent. */
function usePhoneToneSymbol(src: string): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.drawImage(image, 0, 0);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = frame.data;
      for (let index = 0; index < pixels.length; index += 4) {
        const alpha = pixels[index + 3];
        if (alpha < 16) {
          pixels[index + 3] = 0;
          continue;
        }
        const luma =
          (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
        if (luma > 96) {
          pixels[index + 3] = 0;
          continue;
        }
        pixels[index] = 255;
        pixels[index + 1] = 255;
        pixels[index + 2] = 255;
      }
      context.putImageData(frame, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob || cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      });
    };
    image.src = src;
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src]);

  return url;
}

function OwnerHomeSymbol({
  src,
  muted = false,
}: {
  src: string;
  muted?: boolean;
}) {
  const tinted = usePhoneToneSymbol(src);
  if (!tinted) {
    return null;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={tinted}
      alt=""
      width={800}
      height={800}
      className={`h-[1.45rem] w-auto drop-shadow ${muted ? "" : "opacity-75"}`}
      draggable={false}
      aria-hidden="true"
    />
  );
}

function OwnerHomeActions({ complete }: { complete: boolean }) {
  const { beginChromeBodyNav } = useChromeBodyNav();
  return (
    <>
      <div className="flex items-center gap-2">
        {OWNER_HOME_ACTIONS.map(({ mode, icon, requiresComplete }) => {
          const label = OWNER_PAGE_MODE_LABEL[mode];
          if (requiresComplete && !complete) {
            return (
              <button
                key={mode}
                type="button"
                disabled
                aria-label={`${label} (매장 정보를 먼저 작성하세요)`}
                className={`${OWNER_HOME_ACTION_CLASS} opacity-40 disabled:opacity-40`}
              >
                <OwnerHomeSymbol src={icon} muted />
              </button>
            );
          }
          const href = ownerPathForMode(mode);
          return (
            <Link
              key={mode}
              href={href}
              aria-label={label}
              onClick={() => {
                beginChromeBodyNav(href);
              }}
              className={OWNER_HOME_ACTION_CLASS}
            >
              <OwnerHomeSymbol src={icon} />
            </Link>
          );
        })}
      </div>
      <button type="button" aria-label="추가" className={OWNER_HOME_PHONE_TONE}>
        <OwnerHomePlusIcon />
      </button>
    </>
  );
}

function OwnerHomePlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[2.375rem] w-[2.375rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
    >
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

function regularMembersForDisplay(space: AdminSpace): SpaceRegularMember[] {
  if (Array.isArray(space.regularMembers) && space.regularMembers.length > 0) {
    return space.regularMembers;
  }
  // Legacy id-only rows — keep count/avatar parity until backfilled.
  return (space.regularUserIds ?? []).map((userId) => ({
    userId,
    likedAt: space.lastLikedAt || space.createdAt || "",
    lastReservedAt: "",
    imageUrl: "",
  }));
}

function viewFromSpace(space: AdminSpace): OwnerHomeView {
  const complete = isOwnerSpaceInfoComplete(space);
  const images = [
    space.heroImage,
    ...space.menuImages,
    ...space.otherImages,
  ]
    .map((url) => url.trim())
    .filter(Boolean);
  // Same source as public detail: regularMembers → avatar stack / like count.
  const members = regularMembersForDisplay(space);
  const recentReservers = spaceRegularsToAvatarStack(members).slice(
    0,
    MAX_DETAIL_RESERVER_AVATARS,
  );
  return {
    complete,
    name: space.name,
    address: formatSpaceAddress(space.address, space.addressDetail),
    notice: normalizeNoticesText(space.notices),
    images,
    contact: space.contact,
    likeCount: members.length,
    weeklyHoursLines: formatWeeklyHoursLines(
      space.weeklyHours ?? createEmptyWeekSchedule(),
    ),
    recentReservers,
  };
}

/** 사장님홈 — space-detail layout; draft CTA blinks into edit. */
export function OwnerHome() {
  const { user, isReady, isLoggedIn } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<OwnerHomeView | null>(null);

  useEffect(() => {
    if (!isReady || !isLoggedIn || !user?.email || !user.ownerVerified) {
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/owner/space", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          space?: AdminSpace;
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.space) {
          setError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setLoading(false);
          return;
        }
        setView(viewFromSpace(data.space));
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError("네트워크 오류가 발생했습니다.");
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn, user?.email, user?.ownerVerified]);

  if (!isReady || loading) {
    return <ChromeBodyLoadingMessage className="px-0 pt-6" />;
  }

  if (error || !view) {
    return (
      <p className="text-sm text-rsvd-danger" role="alert">
        {error ?? "매장 정보를 불러오지 못했습니다."}
      </p>
    );
  }

  return (
    <article>
      <SpaceImageCarousel
        images={view.complete ? view.images : []}
        spaceName={view.complete ? view.name || "매장" : "매장"}
        phoneHref=""
        showHomeLink={false}
        showPhone={false}
        emptyClassName="bg-rsvd-disabled-bg"
        emptyLogo
        topLeftActions={<OwnerHomeActions complete={view.complete} />}
      />

      <div className="mt-4 flex items-center justify-between gap-3">
        {view.complete ? (
          <h1 className="min-w-0 text-[1.18125rem] font-medium break-words text-rsvd-text">
            {view.name}
          </h1>
        ) : (
          <Link
            href={routes.ownerEdit}
            className="owner-home-draft-cta min-w-0 text-[1.18125rem] font-medium break-words text-rsvd-text"
          >
            매장 정보를 작성하세요.
          </Link>
        )}
        <div className="inline-flex shrink-0 -translate-y-[4px] items-center gap-1 text-rsvd-text-muted">
          <span
            className={`inline-flex translate-y-[2px] items-center justify-center ${DETAIL_LIKE_ICON_CLASS}`}
          >
            <HeartIcon
              className={`fill-rsvd-danger text-rsvd-danger ${DETAIL_LIKE_ICON_CLASS}`}
            />
          </span>
          <span className="translate-y-[4px] text-[1.05rem] font-medium">
            {displayLikeCount(view.likeCount)}
          </span>
        </div>
      </div>

      <SpaceHoursBox lines={view.weeklyHoursLines} />

      {view.complete && view.address ? (
        <p className="mt-[22px] text-[0.84rem] font-bold break-words text-rsvd-text">
          {view.address}
        </p>
      ) : null}

      {view.complete && view.notice ? (
        <section className="mt-5" aria-label="매장 공지사항">
          <SpaceNoticeText
            text={view.notice}
            className="text-sm leading-[1.4625] text-rsvd-text-muted"
          />
        </section>
      ) : null}

      {view.recentReservers.length > 0 ? (
        <div
          className="mt-5 flex min-w-0 flex-wrap items-center gap-1.5"
          aria-label="단골 사용자"
        >
          {view.recentReservers.map((reserver) => (
            <SpaceLikerAvatar
              key={reserver.id}
              reserver={reserver}
              className="h-7 w-7 ring-1 ring-rsvd-border"
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}
