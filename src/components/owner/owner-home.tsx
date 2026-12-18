"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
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
  applyOwnerSpaceOrder,
  OWNER_SPACE_ORDER_BUTTON_LABEL,
} from "@/domain/owner-space-order";
import {
  type OwnerPlaylistLink,
  type OwnerPlaylistProvider,
} from "@/domain/owner-playlist";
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

const OwnerSpaceOrderModal = dynamic(
  () =>
    import("@/components/owner/owner-space-order-modal").then(
      (m) => m.OwnerSpaceOrderModal,
    ),
  { ssr: false },
);

const AdminReservationRegisterModal = dynamic(
  () =>
    import("@/components/owner/admin-reservation-register-modal").then(
      (m) => m.AdminReservationRegisterModal,
    ),
  { ssr: false },
);

const OwnerPlaylistModal = dynamic(
  () =>
    import("@/components/owner/owner-playlist-modal").then(
      (m) => m.OwnerPlaylistModal,
    ),
  { ssr: false },
);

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
  musicPlaylist: OwnerPlaylistLink | null;
};

function playlistProviderLogo(provider: OwnerPlaylistProvider): string {
  if (provider === "youtube") {
    return brandLogos.logoYoutube;
  }
  if (provider === "melon") {
    return brandLogos.logoMelon;
  }
  return brandLogos.logoSpotify;
}

/** Thumbnail top-left actions (수정 always; 영업시간·예외일·comanager once info is complete). */
const OWNER_HOME_ACTIONS: ReadonlyArray<{
  mode: Exclude<OwnerPageMode, "home">;
  icon: string;
  requiresComplete: boolean;
}> = [
  { mode: "edit", icon: brandLogos.symbolEdit, requiresComplete: false },
  { mode: "open", icon: brandLogos.symbolCalendarMask, requiresComplete: true },
  { mode: "exception", icon: brandLogos.symbolException, requiresComplete: true },
];

const OWNER_HOME_COMANAGER_LABEL = "comanager";
/** Owner & supervisor “관리자 예약 등록” (complete stores only). */
const OWNER_HOME_INFO_LABEL = "관리자 예약 등록";
/** Owner-home playlist action (complete stores; destination TBD). */
const OWNER_HOME_PLAYLIST_LABEL = "playlist";

/** Same box as the detail-page phone control (add-store +). */
const OWNER_HOME_CONTROL =
  "pointer-events-auto inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center";

/** Thumbnail feature symbols: 90% of phone-control box; gap between buttons unchanged. */
const OWNER_HOME_ACTION_CONTROL =
  "pointer-events-auto inline-flex h-[2.1375rem] w-[2.1375rem] items-center justify-center";

/** Glyph tone matches the phone control: on-brand white at 75% with the same shadow. */
const OWNER_HOME_PHONE_TONE = `${OWNER_HOME_CONTROL} text-rsvd-on-brand opacity-75 drop-shadow`;

/** Faint disc so the white glyph stays readable on the photo. */
const OWNER_HOME_ACTION_CLASS = `${OWNER_HOME_ACTION_CONTROL} rounded-full bg-rsvd-surface/25 backdrop-blur-sm`;

/**
 * White overlay glyph via CSS mask — paints on first frame (no canvas/blob).
 * Same approach as the profit P&L edit pencil.
 */
function OwnerHomeSymbol({
  src,
  className = "h-[1.305rem] w-[1.305rem]",
  /** When false, parent supplies opacity/shadow (sort / + tone). */
  selfTone = true,
}: {
  src: string;
  className?: string;
  selfTone?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`bg-rsvd-on-brand ${
        selfTone ? "opacity-75 drop-shadow" : ""
      } ${className}`}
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
  showOwnerTools,
  showInfoButton,
  onInfoClick,
}: {
  complete: boolean;
  spaceId: string;
  // + 버튼은 정상 등록된 매장이 1개 이상일 때만 보입니다.
  showAddStore: boolean;
  /** Edit / hours / exception / comanager — owner only (supervisor uses info). */
  showOwnerTools: boolean;
  // 완성 매장 + 사장님·해당 매장 supervisor만.
  showInfoButton: boolean;
  onInfoClick: () => void;
}) {
  const { beginChromeBodyNav } = useChromeBodyNav();
  return (
    <>
      <div className="flex items-center gap-2">
        {showOwnerTools
          ? OWNER_HOME_ACTIONS.map(({ mode, icon, requiresComplete }) => {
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
            })
          : null}
        {showOwnerTools && complete ? (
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
        {showInfoButton ? (
          <button
            type="button"
            aria-label={OWNER_HOME_INFO_LABEL}
            onClick={onInfoClick}
            className={OWNER_HOME_ACTION_CLASS}
          >
            <OwnerHomeSymbol src={brandLogos.symbolInfo} />
          </button>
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

/** Minimal sort glyph: up + down arrows side by side (same tone as +). */
function OwnerHomeSortIcon() {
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
      <path d="M8 16.5V7.5" />
      <path d="M5.5 10 8 7.5 10.5 10" />
      <path d="M16 7.5v9" />
      <path d="M13.5 14 16 16.5 18.5 14" />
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
    musicPlaylist: space.musicPlaylist ?? null,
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
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [adminReservationOpen, setAdminReservationOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);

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
  const showSortStores = views.length >= 2;
  // 관리자 예약: 완성 매장만. 사장님 홈의 매장은 소유/담당(supervisor) 목록이라
  // 여기 뜬 완성 썸네일에서는 해당 매장 권한이 이미 보장됨. 초안·일반 staff 제외.
  const showInfoButton = Boolean(
    view?.complete &&
      (user?.ownerVerified || user?.hasActiveSupervisorDesk),
  );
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
            showAddStore={hasCompleteStore && Boolean(user?.ownerVerified)}
            showOwnerTools={Boolean(user?.ownerVerified)}
            showInfoButton={showInfoButton}
            onInfoClick={() => setAdminReservationOpen(true)}
          />
        }
        bottomLeftActions={
          Boolean(user?.ownerVerified) && view.complete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={OWNER_HOME_PLAYLIST_LABEL}
                onClick={() => {
                  setPlaylistModalOpen(true);
                }}
                className={`pointer-events-auto ${OWNER_HOME_PHONE_TONE}`}
              >
                <OwnerHomeSymbol
                  src={brandLogos.symbolPlaylist}
                  className={`h-[2.375rem] w-[2.375rem]${
                    view.musicPlaylist ? " owner-home-playlist-spin" : ""
                  }`}
                  selfTone={false}
                />
              </button>
              {view.musicPlaylist ? (
                <a
                  href={view.musicPlaylist.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${view.musicPlaylist.provider} 플레이리스트 열기`}
                  className="pointer-events-auto inline-flex items-center justify-center text-rsvd-on-brand opacity-75 drop-shadow"
                >
                  <OwnerHomeSymbol
                    src={playlistProviderLogo(view.musicPlaylist.provider)}
                    className="h-[2.31rem] w-[5.775rem]"
                    selfTone={false}
                  />
                </a>
              ) : null}
            </div>
          ) : null
        }
        bottomRightActions={
          showSortStores && Boolean(user?.ownerVerified) ? (
            <button
              type="button"
              aria-label={OWNER_SPACE_ORDER_BUTTON_LABEL}
              onClick={() => {
                setOrderModalOpen(true);
              }}
              className={`pointer-events-auto ${OWNER_HOME_PHONE_TONE}`}
            >
              <OwnerHomeSortIcon />
            </button>
          ) : null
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

      {view.complete && view.notice.trim().length > 0 ? (
        <section
          className="mt-4 rounded-xl bg-[#F3F3F3] px-4 py-3"
          aria-label="매장 공지사항"
        >
          <SpaceNoticeText
            text={view.notice}
            className="text-sm leading-[1.4625] text-rsvd-text-muted"
          />
        </section>
      ) : null}

      <SpaceHoursBox lines={view.weeklyHoursLines} />

      {view.complete && view.address ? (
        <p className="mt-[22px] text-[0.84rem] font-bold break-words text-rsvd-text">
          {view.address}
        </p>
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

      {playlistModalOpen ? (
        <OwnerPlaylistModal
          open={playlistModalOpen}
          spaceId={view.id}
          initialUrl={view.musicPlaylist?.url ?? ""}
          onClose={() => {
            setPlaylistModalOpen(false);
          }}
          onSaved={(playlist) => {
            setViews((current) =>
              current.map((row) =>
                row.id === view.id
                  ? { ...row, musicPlaylist: playlist }
                  : row,
              ),
            );
          }}
        />
      ) : null}

      {orderModalOpen ? (
        <OwnerSpaceOrderModal
          open={orderModalOpen}
          spaces={views.map((row) => ({
            id: row.id,
            name: row.name,
            complete: row.complete,
          }))}
          onClose={() => {
            setOrderModalOpen(false);
          }}
          onSaved={(orderedIds) => {
            const nextViews = applyOwnerSpaceOrder(views, orderedIds);
            setViews(nextViews);
            setSelectedIndex(0);
            const first = nextViews[0];
            if (first) {
              setOwnerSelectedSpaceId(first.id);
            }
          }}
        />
      ) : null}

      {adminReservationOpen ? (
        <AdminReservationRegisterModal
          open={adminReservationOpen}
          spaceId={view.id}
          spaceName={view.name || "매장"}
          onClose={() => {
            setAdminReservationOpen(false);
          }}
        />
      ) : null}
    </article>
  );
}
