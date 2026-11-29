"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { SpaceHoursBox } from "@/components/space/space-hours-box";
import { SpaceImageCarousel } from "@/components/space/space-image-carousel";
import { SpaceNoticeText } from "@/components/space/space-notice-text";
import {
  adminSpaceRegularCount,
  createEmptyWeekSchedule,
  formatWeeklyHoursLines,
  isOwnerSpaceInfoComplete,
  normalizeNoticesText,
  type AdminSpace,
} from "@/domain/admin-space";
import {
  displayLikeCount,
  spaceRegularsToAvatarStack,
  type SpaceRegularMember,
} from "@/domain/space";
import { routes } from "@/lib/routes";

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
  recentReservers: { id: string; imageUrl: string }[];
};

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
  const members = regularMembersForDisplay(space);
  const recentReservers = spaceRegularsToAvatarStack(members).slice(
    0,
    MAX_DETAIL_RESERVER_AVATARS,
  );
  return {
    complete,
    name: space.name,
    address: space.address,
    notice: normalizeNoticesText(space.notices),
    images,
    contact: space.contact,
    likeCount: adminSpaceRegularCount({
      ...space,
      regularMembers: members,
      regularUserIds: members.map((member) => member.userId),
    }),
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
    return <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>;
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
        showBackLink={false}
        showPhone={false}
        emptyClassName="bg-rsvd-disabled-bg"
        emptyLogo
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
            <HeartIcon />
          </span>
          <span className="translate-y-[4px] text-[1.05rem] font-medium">
            {displayLikeCount(view.likeCount)}
          </span>
        </div>
      </div>

      <SpaceHoursBox lines={view.weeklyHoursLines} />

      {view.complete && view.address ? (
        <p className="mt-[17px] text-[0.84rem] font-bold break-words text-rsvd-text">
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
          {view.recentReservers.map((reserver) =>
            reserver.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={reserver.id}
                src={reserver.imageUrl}
                alt=""
                className="h-7 w-7 rounded-full object-cover ring-1 ring-rsvd-border"
              />
            ) : (
              <span
                key={reserver.id}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-rsvd-tint text-[0.65rem] font-medium text-rsvd-brand ring-1 ring-rsvd-border"
                aria-hidden
              >
                ·
              </span>
            ),
          )}
        </div>
      ) : null}
    </article>
  );
}

function HeartIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`block shrink-0 fill-rsvd-danger text-rsvd-danger ${DETAIL_LIKE_ICON_CLASS}`}
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20.5s-6.9-4.35-6.9-9.45c0-2.55 2.1-4.55 4.65-4.55 1.45 0 2.75.7 3.55 1.8.8-1.1 2.1-1.8 3.55-1.8 2.55 0 4.65 2 4.65 4.55 0 5.1-6.9 9.45-6.9 9.45z" />
    </svg>
  );
}
