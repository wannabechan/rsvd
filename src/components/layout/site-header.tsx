"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { IconNotice } from "@/components/admin/admin-icons";
import { useAuth } from "@/components/auth/auth-context";
import { useLoginBoot } from "@/components/auth/login-boot-context";
import {
  hasPrivilegeAvatarRing,
  UserAvatar,
} from "@/components/auth/user-avatar";
import { HeaderLogo } from "@/components/layout/header-logo";
import {
  ProfileHeaderModes,
  type OwnerChromeAnim,
} from "@/components/layout/profile-header-modes";
import { OwnerVerifyModal } from "@/components/profile/owner-verify-modal";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import {
  DEFAULT_PROFILE_HEADER_MODE,
  OWNER_PAGE_MODES,
  profileHeaderModesForUser,
  type OwnerPageMode,
  type ProfileHeaderMode,
} from "@/domain/profile-header-modes";
import {
  isOwnerPath,
  isSpaceDetailPathname,
  ownerModeForPath,
  ownerPathForMode,
  routes,
} from "@/lib/routes";

const HEADER_ICON_CLASS = "h-[1.65rem] w-[1.65rem]";
const OWNER_VERIFY_QUERY = "ownerVerify";

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { bumpLoginBoot } = useLoginBoot();
  const { user, isLoggedIn } = useAuth();
  const { activeChat, endChat } = useReservationChat();
  const onProfile = pathname === routes.profile;
  const onOwner = isOwnerPath(pathname);
  const ownerMode = ownerModeForPath(pathname);
  const onProfileChrome = onProfile || onOwner;
  const onSpaceDetail = isSpaceDetailPathname(pathname);
  const needsOwnerVerify = Boolean(
    isLoggedIn && user?.canOwnerVerify && !user?.ownerVerified,
  );
  const profileModes = user ? profileHeaderModesForUser(user) : [];
  const [profileMode, setProfileMode] = useState<ProfileHeaderMode>(
    DEFAULT_PROFILE_HEADER_MODE,
  );
  const [ownerVerifyOpen, setOwnerVerifyOpen] = useState(false);
  const [ownerAnim, setOwnerAnim] = useState<OwnerChromeAnim>(() =>
    isOwnerPath(pathname) ? "on" : "off",
  );

  useEffect(() => {
    if (onOwner && ownerAnim === "off") {
      // Hard landing / refresh on owner routes — skip enter choreography.
      setOwnerAnim("on");
    }
    if (!onOwner && !onProfile && ownerAnim !== "off" && ownerAnim !== "exit") {
      setOwnerAnim("off");
    }
  }, [onOwner, onProfile, ownerAnim]);

  useEffect(() => {
    if (!onProfile) {
      return;
    }
    // Home notice → profile + lock modal (same as tapping the lock symbol).
    if (searchParams.get(OWNER_VERIFY_QUERY) === "1") {
      setProfileMode("lock");
      setOwnerVerifyOpen(true);
      router.replace(routes.profile);
      return;
    }
    if (!ownerVerifyOpen && ownerAnim === "off") {
      setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
    }
  }, [onProfile, searchParams, router, ownerVerifyOpen, ownerAnim]);

  const handleOwnerAnimComplete = useCallback(
    (anim: "enter" | "exit") => {
      if (anim === "enter") {
        setOwnerAnim("on");
        router.push(routes.owner);
        return;
      }
      setOwnerAnim("off");
      setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
      router.push(routes.profile);
    },
    [router],
  );

  function openInitialLogin() {
    // Bump remounts LoginForm to the email step even if /login was cached.
    bumpLoginBoot();
    if (pathname !== routes.login) {
      router.push(routes.login);
    }
  }

  function leaveProfile() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.replace(routes.spaceList);
  }

  function leaveOwnerToProfileSettings() {
    if (ownerAnim === "enter" || ownerAnim === "exit") {
      return;
    }
    if (ownerAnim === "off") {
      setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
      router.push(routes.profile);
      return;
    }
    setOwnerAnim("exit");
  }

  function handleProfileModeSelect(mode: ProfileHeaderMode) {
    if (ownerAnim === "enter" || ownerAnim === "exit") {
      return;
    }
    setProfileMode(mode);
    if (mode === "setting") {
      if (ownerAnim === "on" || onOwner) {
        setOwnerAnim("exit");
        return;
      }
      router.push(routes.profile);
      return;
    }
    if (mode === "lock") {
      if (!onProfile) {
        router.push(routes.profileOwnerVerify);
        return;
      }
      setOwnerVerifyOpen(true);
      return;
    }
    if (mode === "admin") {
      router.push(routes.admin);
      return;
    }
    if (mode === "manager") {
      if (ownerAnim === "off") {
        setOwnerAnim("enter");
      }
      return;
    }
    // symbol / calendar — pages wired later.
  }

  function handleOwnerModeSelect(mode: OwnerPageMode) {
    if (ownerAnim !== "on") {
      return;
    }
    router.push(ownerPathForMode(mode));
  }

  const showOwnerChrome =
    ownerAnim === "enter" || ownerAnim === "on" || ownerAnim === "exit";

  return (
    <header className="relative z-50 shrink-0">
      {/* Fixed action row (h-10) + py-4 keeps header height identical across modes. */}
      <div
        className={`flex h-[4.5rem] w-full items-center justify-between border-b border-rsvd-border px-4 ${
          onProfileChrome || showOwnerChrome ? "bg-rsvd-bg" : "bg-rsvd-surface"
        }`}
      >
        <div className="flex h-10 min-w-0 items-center">
          {(onProfileChrome || showOwnerChrome) && isLoggedIn && user ? (
            <ProfileHeaderModes
              modes={profileModes}
              selected={showOwnerChrome ? "manager" : profileMode}
              onSelect={handleProfileModeSelect}
              ownerAnim={ownerAnim}
              ownerModes={OWNER_PAGE_MODES}
              ownerSelected={ownerMode ?? "edit"}
              onOwnerSelect={handleOwnerModeSelect}
              onOwnerAnimComplete={handleOwnerAnimComplete}
            />
          ) : needsOwnerVerify ? (
            <button
              type="button"
              onClick={() => {
                router.push(routes.profileOwnerVerify);
              }}
              className="owner-verify-notice inline-flex h-10 min-w-0 max-w-full items-center gap-1.5 text-left text-sm font-normal text-rsvd-text"
              aria-label="사장님 인증을 진행하세요."
            >
              <IconNotice className="h-4 w-4 shrink-0" />
              <span className="min-w-0 truncate">사장님 인증을 진행하세요.</span>
            </button>
          ) : (
            <HeaderLogo />
          )}
        </div>

        <nav className="ml-auto flex h-10 min-w-0 items-center">
          {activeChat ? (
            <button
              type="button"
              aria-label="예약챗 닫기"
              onClick={endChat}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
            >
              <HeaderActionIcon asBack={false} />
            </button>
          ) : showOwnerChrome ? (
            <button
              type="button"
              aria-label="프로필 설정으로 돌아가기"
              onClick={leaveOwnerToProfileSettings}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
            >
              <HeaderActionIcon asBack />
            </button>
          ) : onProfile ? (
            <button
              type="button"
              aria-label="프로필 닫기"
              onClick={leaveProfile}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
            >
              <HeaderActionIcon asBack={false} />
            </button>
          ) : isLoggedIn && user ? (
            <Link
              href={routes.profile}
              aria-label="프로필"
              className="inline-flex h-10 max-w-[11rem] items-center gap-2 rounded-full"
            >
              {!onSpaceDetail ? (
                <span
                  className={`min-w-0 truncate text-sm font-normal text-rsvd-text ${
                    hasPrivilegeAvatarRing(user) ? "-translate-x-[3px]" : ""
                  }`}
                >
                  {user.nickname}
                </span>
              ) : null}
              <UserAvatar user={user} />
            </Link>
          ) : (
            <button
              type="button"
              onClick={openInitialLogin}
              className="inline-flex h-10 items-center justify-center px-0 text-sm font-normal text-rsvd-text"
            >
              로그인
            </button>
          )}
        </nav>
      </div>

      {ownerVerifyOpen ? (
        <OwnerVerifyModal
          onClose={() => {
            setOwnerVerifyOpen(false);
            if (onProfile) {
              setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
            }
          }}
          onVerified={() => {
            setOwnerVerifyOpen(false);
            if (onProfile) {
              setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
            }
          }}
        />
      ) : null}
    </header>
  );
}

/** X ↔ ← morph: counterclockwise rotate while crossfading paths. */
function HeaderActionIcon({ asBack }: { asBack: boolean }) {
  return (
    <span className="relative inline-flex h-[1.65rem] w-[1.65rem]">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`header-action-icon absolute inset-0 ${HEADER_ICON_CLASS} ${
          asBack ? "header-action-icon-out" : "header-action-icon-in"
        }`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`header-action-icon absolute inset-0 ${HEADER_ICON_CLASS} ${
          asBack ? "header-action-icon-in" : "header-action-icon-prep"
        }`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 12H5" />
        <path d="M12 5l-7 7 7 7" />
      </svg>
    </span>
  );
}
