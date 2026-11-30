"use client";

import { useAuth } from "@/components/auth/auth-context";
import { FloatingAddButton } from "@/components/layout/floating-add-button";
import { SpaceCard } from "@/components/space/space-card";
import { normalizeInterestRegions } from "@/domain/interest-region";
import {
  MY_LIKED_SPACES_EMPTY_MESSAGE,
  sortSpacesForHomeFeed,
  type SpaceItem,
} from "@/domain/space";
import { usePatchedSpaces } from "@/lib/space-like-state";

type SpaceListProps = {
  spaces: SpaceItem[];
};

export function SpaceList({ spaces }: SpaceListProps) {
  const { user, isReady, isLoggedIn } = useAuth();
  const patchedSpaces = usePatchedSpaces(spaces);
  const interestRegions = normalizeInterestRegions(user?.interestRegions);
  const platformSpaces = sortSpacesForHomeFeed(patchedSpaces, interestRegions);

  if (!isReady) {
    return (
      <>
        <div className="px-4 pb-24 pt-4">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
        <FloatingAddButton attention />
      </>
    );
  }

  if (!isLoggedIn || !user) {
    return (
      <>
        <div className="px-4 pb-24 pt-4">
          <SpaceGrid spaces={platformSpaces} />
        </div>
        <FloatingAddButton attention />
      </>
    );
  }

  const myLikedSpaces = patchedSpaces.filter((space) => space.likedByCurrentUser);
  const otherSpaces = platformSpaces.filter((space) => !space.likedByCurrentUser);
  // First grid row (2 cols) sits inside the ivory wash; remaining rows stay on white.
  const lovedFirstRow = otherSpaces.slice(0, 2);
  const lovedRestRows = otherSpaces.slice(2);
  const needsFavoriteAttention = myLikedSpaces.length === 0;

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
              <SpaceGrid spaces={myLikedSpaces} />
            </div>
          ) : (
            <p className="mt-[17px] whitespace-pre-line text-[1.1375rem] leading-relaxed text-rsvd-text-muted">
              {MY_LIKED_SPACES_EMPTY_MESSAGE}
            </p>
          )}
        </section>

        {/*
          Full-bleed ivory wash: starts at the single rule and fades out by the
          bottom of the first loved-stores card row (--rsvd-bg is the lightest
          tinted token on the white shell).
        */}
        <div className="mt-[30px] -mx-4 bg-gradient-to-b from-rsvd-bg to-transparent">
          <div className="px-4">
            <hr
              className="m-0 border-0 border-t border-rsvd-border"
              aria-hidden="true"
            />
            <section
              aria-labelledby="loved-spaces-heading"
              className="mt-[30px]"
            >
              <h2
                id="loved-spaces-heading"
                className="mt-[3px] text-sm font-medium text-rsvd-text"
              >
                rsvd.에서 사랑받는 매장들
              </h2>
              <div className="mt-[17px]">
                <SpaceGrid
                  spaces={lovedFirstRow}
                  heartOutline
                  showMessenger={false}
                />
              </div>
            </section>
          </div>
        </div>

        {lovedRestRows.length > 0 ? (
          <div className="mt-[26px]">
            <SpaceGrid
              spaces={lovedRestRows}
              heartOutline
              showMessenger={false}
            />
          </div>
        ) : null}
      </div>
      <FloatingAddButton attention={needsFavoriteAttention} />
    </>
  );
}

function SpaceGrid({
  spaces,
  heartOutline = false,
  showMessenger = true,
}: {
  spaces: SpaceItem[];
  heartOutline?: boolean;
  showMessenger?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-[26px]">
      {spaces.map((space) => (
        <SpaceCard
          key={space.id}
          space={space}
          heartOutline={heartOutline}
          showMessenger={showMessenger}
        />
      ))}
    </div>
  );
}
