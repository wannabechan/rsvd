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

        <div
          className="my-[30px] flex flex-col gap-1"
          aria-hidden="true"
        >
          <hr className="m-0 border-0 border-t border-rsvd-border" />
          <hr className="m-0 border-0 border-t border-rsvd-border" />
        </div>

        <section aria-labelledby="loved-spaces-heading">
          <h2
            id="loved-spaces-heading"
            className="mt-[3px] text-sm font-medium text-rsvd-text"
          >
            rsvd.에서 사랑받는 매장들
          </h2>
          <div className="mt-[17px]">
            <SpaceGrid spaces={otherSpaces} heartOutline showMessenger={false} />
          </div>
        </section>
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
