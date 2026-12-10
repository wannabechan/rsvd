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
import {
  getOwnerSelectedSpaceId,
  setOwnerSelectedSpaceId,
} from "@/lib/owner-selected-space";
import {
  ownerComanagerForSpace,
  ownerEditForSpace,
  ownerExceptionsForSpace,
  ownerHoursForSpace,
  routes,
} from "@/lib/routes";

const DETAIL_LIKE_ICON_CLASS = "h-[1.875rem] w-[1.875rem]";
const MAX_DETAIL_RESERVER_AVATARS = 7;

type OwnerHomeView = {
  id: string;
  active: boolean;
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

/** Thumbnail top-left actions (수정 always; 영업시간·예외일·comanager once info is complete). */
const OWNER_HOME_ACTIONS: ReadonlyArray<{
  mode: Exclude<OwnerPageMode, "home">;
  icon: string;
  requiresComplete: boolean;
}> = [
  { mode: "edit", icon: brandLogos.symbolEdit, requiresComplete: false },
  { mode: "open", icon: brandLogos.symbolCalendar, requiresComplete: true },
  { mode: "exception", icon: brandLogos.symbolException, requiresComplete: true },
];

const OWNER_HOME_COMANAGER_LABEL = "comanager";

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

function OwnerHomeSymbol({ src }: { src: string }) {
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
      className="h-[1.45rem] w-auto drop-shadow opacity-75"
      draggable={false}
      aria-hidden="true"
    />
  );
}

function ownerHrefForMode(
  mode: Exclude<OwnerPageMode, "home">,
  spaceId: string,
): string {
  if (mode === "edit") {
    return ownerEditForSpace(spaceId);
  }
  if (mode === "open") {
    return ownerHoursForSpace(spaceId);
  }
  return ownerExceptionsForSpace(spaceId);
}

function OwnerHomeActions({
  complete,
  spaceId,
  showAddStore,
}: {
  complete: boolean;
  spaceId: string;
  // + 버튼은 정상 등록된 매장이 1개 이상일 때만 보입니다.
  showAddStore: boolean;
}) {
  const { beginChromeBodyNav } = useChromeBodyNav();
  return (
    <>
      <div className="flex items-center gap-2">
        {OWNER_HOME_ACTIONS.map(({ mode, icon, requiresComplete }) => {
          const label = OWNER_PAGE_MODE_LABEL[mode];
          // Hidden until the store info is complete (no disabled placeholders).
          if (requiresComplete && !complete) {
            return null;
          }
          const href = ownerHrefForMode(mode, spaceId);
          const attention =
            mode === "edit" && !complete ? " owner-home-draft-cta" : "";
          return (
            <Link
              key={mode}
              href={href}
              aria-label={label}
              onClick={() => {
                setOwnerSelectedSpaceId(spaceId);
                beginChromeBodyNav(href);
              }}
              className={`${OWNER_HOME_ACTION_CLASS}${attention}`}
            >
              <OwnerHomeSymbol src={icon} />
            </Link>
          );
        })}
        {complete ? (
          <Link
            href={ownerComanagerForSpace(spaceId)}
            aria-label={OWNER_HOME_COMANAGER_LABEL}
            onClick={() => {
              setOwnerSelectedSpaceId(spaceId);
              beginChromeBodyNav(ownerComanagerForSpace(spaceId));
            }}
            className={OWNER_HOME_ACTION_CLASS}
          >
            <OwnerHomeSymbol src={brandLogos.symbolCowork} />
          </Link>
        ) : null}
      </div>
      {showAddStore ? (
        <Link
          href={routes.ownerNewSpace}
          aria-label="새 매장 추가"
          onClick={() => {
            beginChromeBodyNav(routes.ownerNewSpace);
          }}
          className={OWNER_HOME_PHONE_TONE}
        >
          <OwnerHomePlusIcon />
        </Link>
      ) : null}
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
    id: space.id,
    active: space.active,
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
  const [views, setViews] = useState<OwnerHomeView[]>([]);
  // Thumbnail carousel = one slide per store; this index is the subject
  // store for the detail sections and the edit/hours/exceptions actions.
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    // Server decides owner session (403 → error shown); gating on the local
    // ownerVerified flag would strand the home on "불러오는 중…" when the
    // profile state lags behind a fresh verification.
    if (!isReady || !isLoggedIn || !user?.email) {
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/owner/spaces", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          spaces?: AdminSpace[];
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.spaces) {
          setError(data.error ?? "매장 정보를 불러오지 못했습니다.");
          setLoading(false);
          return;
        }
        const nextViews = data.spaces.map(viewFromSpace);
        setViews(nextViews);
        const preferredId = getOwnerSelectedSpaceId();
        const preferredIndex = preferredId
          ? nextViews.findIndex((row) => row.id === preferredId)
          : -1;
        setSelectedIndex((current) =>
          preferredIndex >= 0
            ? preferredIndex
            : Math.min(current, Math.max(nextViews.length - 1, 0)),
        );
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
    return <ChromeBodyLoadingMessage className="px-0 py-0" />;
  }

  const view = views[Math.min(selectedIndex, views.length - 1)] ?? null;
  // 새 매장 추가(+)는 정상 등록된 매장이 1개 이상일 때만 표시합니다.
  const hasCompleteStore = views.some((row) => row.complete);
  if (!error && !loading && views.length === 0) {
    // 정상 등록된 매장이 없으면 새 매장을 추가할 수 없습니다.
    return (
      <div className="flex flex-col items-start gap-3 px-0 pt-6">
        <p className="text-sm text-rsvd-text-muted">
          아직 연결된 매장이 없습니다.
        </p>
      </div>
    );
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
        images={views.map((row) =>
          row.complete ? (row.images[0] ?? "") : "",
        )}
        spaceName={view.complete ? view.name || "매장" : "매장"}
        phoneHref=""
        showHomeLink={false}
        showPhone={false}
        bottomRightLabel={view.active ? "on" : "off"}
        emptyClassName="bg-rsvd-disabled-text"
        topLeftActions={
          <OwnerHomeActions
            complete={view.complete}
            spaceId={view.id}
            showAddStore={hasCompleteStore}
          />
        }
        activeIndex={selectedIndex}
        onActiveIndexChange={(nextIndex) => {
          setSelectedIndex(nextIndex);
          const nextView = views[nextIndex];
          if (nextView) {
            setOwnerSelectedSpaceId(nextView.id);
          }
        }}
        onPrevSlide={() => {
          const nextIndex = Math.max(selectedIndex - 1, 0);
          setSelectedIndex(nextIndex);
          const nextView = views[nextIndex];
          if (nextView) {
            setOwnerSelectedSpaceId(nextView.id);
          }
        }}
        onNextSlide={() => {
          const nextIndex = Math.min(selectedIndex + 1, views.length - 1);
          setSelectedIndex(nextIndex);
          const nextView = views[nextIndex];
          if (nextView) {
            setOwnerSelectedSpaceId(nextView.id);
          }
        }}
        showPrevSlide={views.length > 1 && selectedIndex > 0}
        showNextSlide={views.length > 1 && selectedIndex < views.length - 1}
      />

      <div className="mt-4 flex items-center justify-between gap-3">
        {view.complete ? (
          <h1 className="min-w-0 text-[1.18125rem] font-medium break-words text-rsvd-text">
            {view.name}
          </h1>
        ) : (
          <Link
            href={ownerEditForSpace(view.id)}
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
              filled={false}
              strokeWidth={2}
              nonScalingStroke
              className={`text-rsvd-danger ${DETAIL_LIKE_ICON_CLASS}`}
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
