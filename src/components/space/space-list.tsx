"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { IconClose, IconSearch } from "@/components/admin/admin-icons";
import { useAuth } from "@/components/auth/auth-context";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { FloatingAddButton } from "@/components/layout/floating-add-button";
import { SpaceCard } from "@/components/space/space-card";
import { fetchGuestReservationRequestThreads } from "@/data/reservation-request-client";
import { normalizeInterestRegions } from "@/domain/interest-region";
import {
  homeFavoriteReservationLabelsBySpaceId,
  listUpcomingApprovedGuestReservations,
  shouldBlinkUpcomingReservationSlot,
} from "@/domain/profile-calendar";
import {
  MY_LIKED_SPACES_EMPTY_MESSAGE,
  sortMyLikedSpacesForHome,
  sortSpacesForHomeFeed,
  spaceMatchesHomeSearchQuery,
  type SpaceItem,
} from "@/domain/space";
import { usePatchedSpaces } from "@/lib/space-like-state";

const PhoneVerifyHomePrompt = dynamic(
  () =>
    import("@/components/profile/phone-verify-prompt-modal").then(
      (mod) => mod.PhoneVerifyHomePrompt,
    ),
  { ssr: false },
);

type SpaceListProps = {
  spaces: SpaceItem[];
};

export function SpaceList({ spaces }: SpaceListProps) {
  const { user, isReady, isLoggedIn } = useAuth();
  // Home paint is immediate from props; end chrome nav as soon as list mounts.
  useEndChromeBodyNavWhen(true);
  const patchedSpaces = usePatchedSpaces(spaces);
  const interestRegions = normalizeInterestRegions(user?.interestRegions);
  const platformSpaces = sortSpacesForHomeFeed(patchedSpaces, interestRegions);
  const [lovedSearchOpen, setLovedSearchOpen] = useState(false);
  const [lovedSearchQuery, setLovedSearchQuery] = useState("");
  const lovedSearchInputRef = useRef<HTMLInputElement>(null);
  const [favoriteReservationLabels, setFavoriteReservationLabels] = useState<
    Record<string, string>
  >({});
  const [favoriteReservationBlinkBySpaceId, setFavoriteReservationBlinkBySpaceId] =
    useState<Record<string, boolean>>({});
  const [favoriteUpcomingStartsAtBySpaceId, setFavoriteUpcomingStartsAtBySpaceId] =
    useState<Record<string, number>>({});

  useEffect(() => {
    if (!lovedSearchOpen) {
      return;
    }
    lovedSearchInputRef.current?.focus();
  }, [lovedSearchOpen]);

  useEffect(() => {
    if (!isReady || !isLoggedIn) {
      setFavoriteReservationLabels({});
      setFavoriteReservationBlinkBySpaceId({});
      setFavoriteUpcomingStartsAtBySpaceId({});
      return;
    }
    let cancelled = false;

    async function loadFavoriteReservations() {
      const result = await fetchGuestReservationRequestThreads({
        view: "summary",
      });
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setFavoriteReservationLabels({});
        setFavoriteReservationBlinkBySpaceId({});
        setFavoriteUpcomingStartsAtBySpaceId({});
        return;
      }
      const upcoming = listUpcomingApprovedGuestReservations(result.requests);
      const labels = homeFavoriteReservationLabelsBySpaceId(upcoming);
      const blinks: Record<string, boolean> = {};
      const startsAt: Record<string, number> = {};
      for (const row of upcoming) {
        if (startsAt[row.spaceId] != null) {
          continue;
        }
        startsAt[row.spaceId] = row.startsAtMs;
        blinks[row.spaceId] = shouldBlinkUpcomingReservationSlot(row.dateKey);
      }
      setFavoriteReservationLabels(labels);
      setFavoriteReservationBlinkBySpaceId(blinks);
      setFavoriteUpcomingStartsAtBySpaceId(startsAt);
    }

    void loadFavoriteReservations();
    return () => {
      cancelled = true;
    };
  }, [isReady, isLoggedIn]);

  // Paint the feed immediately; refine liked/other split once auth is ready.
  if (!isReady || !isLoggedIn || !user) {
    return (
      <>
        <div className="px-4 pb-24 pt-4">
          <SpaceGrid spaces={platformSpaces} />
        </div>
        <FloatingAddButton attention />
      </>
    );
  }

  const myLikedSpaces = sortMyLikedSpacesForHome(
    patchedSpaces.filter((space) => space.likedByCurrentUser),
    favoriteUpcomingStartsAtBySpaceId,
    interestRegions,
  );
  const otherSpaces = platformSpaces.filter((space) => !space.likedByCurrentUser);
  const filteredOtherSpaces = lovedSearchOpen
    ? otherSpaces.filter((space) =>
        spaceMatchesHomeSearchQuery(space, lovedSearchQuery),
      )
    : otherSpaces;
  // No favorites yet → same 2-col card grid as 단골집. After ≥1 favorite → row list.
  const useLovedRowLayout = myLikedSpaces.length > 0;
  // First two items sit inside the ivory wash; the rest stay on white.
  const lovedFirstChunk = filteredOtherSpaces.slice(0, 2);
  const lovedRestChunk = filteredOtherSpaces.slice(2);
  const needsFavoriteAttention = myLikedSpaces.length === 0;

  function closeLovedSearch() {
    setLovedSearchOpen(false);
    setLovedSearchQuery("");
  }

  return (
    <>
      <div className="px-4 pb-24 pt-4">
        <section aria-labelledby="my-liked-spaces-heading">
          <h2
            id="my-liked-spaces-heading"
            className="mt-[3px] text-sm font-medium text-rsvd-text"
          >
            내가 애정하는 단골집
          </h2>
          {myLikedSpaces.length > 0 ? (
            <div className="mt-[17px]">
              <SpaceGrid
                spaces={myLikedSpaces}
                slotLabelsBySpaceId={favoriteReservationLabels}
                slotLabelBlinkBySpaceId={favoriteReservationBlinkBySpaceId}
                showPlaylistRecord
              />
            </div>
          ) : (
            <p className="mt-[17px] whitespace-pre-line text-[1.1375rem] leading-relaxed text-rsvd-text-muted">
              {MY_LIKED_SPACES_EMPTY_MESSAGE}
            </p>
          )}
        </section>

        {/*
          Full-bleed ivory wash: starts at the single rule and fades out by the
          bottom of the first loved-stores list rows (--rsvd-bg is the lightest
          tinted token on the white shell).
        */}
        <div className="mt-[30px] -mx-4 bg-gradient-to-b from-rsvd-bg to-transparent">
          <hr
            className="m-0 w-full border-0 border-t border-rsvd-border"
            aria-hidden="true"
          />
          <div className="px-4">
            <section
              aria-label="rsvd.에서 사랑받는 매장들"
              className="mt-[30px]"
            >
              {lovedSearchOpen ? (
                <div className="mt-[3px] flex items-end gap-2">
                  <label className="sr-only" htmlFor="loved-spaces-search">
                    매장 이름 또는 주소 검색
                  </label>
                  <input
                    ref={lovedSearchInputRef}
                    id="loved-spaces-search"
                    type="text"
                    value={lovedSearchQuery}
                    onChange={(event) =>
                      setLovedSearchQuery(event.target.value)
                    }
                    placeholder="매장명·주소 검색"
                    autoComplete="off"
                    enterKeyHint="search"
                    className="reservation-chat-input min-h-11 min-w-0 flex-1 rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm leading-snug text-rsvd-text outline-none placeholder:text-rsvd-text-muted"
                  />
                  <button
                    type="button"
                    aria-label="검색 닫기"
                    onClick={closeLovedSearch}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
                  >
                    <IconClose className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="mt-[3px] flex min-h-8 items-center justify-between gap-2">
                  <h2
                    id="loved-spaces-heading"
                    className="min-w-0 text-sm font-medium text-rsvd-text"
                  >
                    rsvd.에서 사랑받는 매장들
                  </h2>
                  <button
                    type="button"
                    aria-label="매장 검색"
                    onClick={() => setLovedSearchOpen(true)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
                  >
                    <IconSearch className="h-4 w-4" />
                  </button>
                </div>
              )}
              <div className="mt-[17px]">
                {filteredOtherSpaces.length === 0 ? (
                  <p className="text-sm text-rsvd-text-muted">
                    {lovedSearchOpen && lovedSearchQuery.trim()
                      ? "검색 결과가 없습니다."
                      : "표시할 매장이 없습니다."}
                  </p>
                ) : useLovedRowLayout ? (
                  <SpaceRowList
                    spaces={lovedFirstChunk}
                    heartOutline
                    slotLabelsBySpaceId={favoriteReservationLabels}
                    slotLabelBlinkBySpaceId={favoriteReservationBlinkBySpaceId}
                  />
                ) : (
                  <SpaceGrid
                    spaces={lovedFirstChunk}
                    heartOutline
                    slotLabelsBySpaceId={favoriteReservationLabels}
                    slotLabelBlinkBySpaceId={favoriteReservationBlinkBySpaceId}
                  />
                )}
              </div>
            </section>
          </div>
        </div>

        {lovedRestChunk.length > 0 ? (
          <div className={useLovedRowLayout ? "mt-[18px]" : "mt-[26px]"}>
            {useLovedRowLayout ? (
              <SpaceRowList
                spaces={lovedRestChunk}
                heartOutline
                slotLabelsBySpaceId={favoriteReservationLabels}
                slotLabelBlinkBySpaceId={favoriteReservationBlinkBySpaceId}
              />
            ) : (
              <SpaceGrid
                spaces={lovedRestChunk}
                heartOutline
                slotLabelsBySpaceId={favoriteReservationLabels}
                slotLabelBlinkBySpaceId={favoriteReservationBlinkBySpaceId}
              />
            )}
          </div>
        ) : null}
      </div>
      {lovedSearchOpen ? null : (
        <FloatingAddButton attention={needsFavoriteAttention} />
      )}
      <PhoneVerifyHomePrompt />
    </>
  );
}

function SpaceGrid({
  spaces,
  heartOutline = false,
  showMessenger = true,
  slotLabelsBySpaceId,
  slotLabelBlinkBySpaceId,
  showPlaylistRecord = false,
}: {
  spaces: SpaceItem[];
  heartOutline?: boolean;
  showMessenger?: boolean;
  slotLabelsBySpaceId?: Readonly<Record<string, string>>;
  slotLabelBlinkBySpaceId?: Readonly<Record<string, boolean>>;
  showPlaylistRecord?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-[26px]">
      {spaces.map((space, index) => (
        <SpaceCard
          key={space.id}
          space={space}
          heartOutline={heartOutline}
          showMessenger={
            showMessenger &&
            !space.viewerOwnsSpace &&
            !space.viewerStaffsSpace &&
            !space.viewerSupervisesSpace
          }
          slotLabel={slotLabelsBySpaceId?.[space.id] ?? null}
          slotLabelBlink={Boolean(slotLabelBlinkBySpaceId?.[space.id])}
          priority={index < 4}
          showReservedMark={Boolean(slotLabelsBySpaceId?.[space.id])}
          showPlaylistRecord={showPlaylistRecord}
        />
      ))}
    </div>
  );
}

/** One store per row — loved feed and live search results. */
function SpaceRowList({
  spaces,
  heartOutline = false,
  showMessenger = true,
  slotLabelsBySpaceId,
  slotLabelBlinkBySpaceId,
}: {
  spaces: SpaceItem[];
  heartOutline?: boolean;
  showMessenger?: boolean;
  slotLabelsBySpaceId?: Readonly<Record<string, string>>;
  slotLabelBlinkBySpaceId?: Readonly<Record<string, boolean>>;
}) {
  return (
    <div className="flex flex-col gap-[18px]">
      {spaces.map((space, index) => (
        <SpaceCard
          key={space.id}
          space={space}
          variant="row"
          heartOutline={heartOutline}
          showMessenger={
            showMessenger &&
            !space.viewerOwnsSpace &&
            !space.viewerStaffsSpace &&
            !space.viewerSupervisesSpace
          }
          slotLabel={slotLabelsBySpaceId?.[space.id] ?? null}
          slotLabelBlink={Boolean(slotLabelBlinkBySpaceId?.[space.id])}
          priority={index < 6}
          showReservedMark={Boolean(slotLabelsBySpaceId?.[space.id])}
        />
      ))}
    </div>
  );
}
