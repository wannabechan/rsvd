"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { IconNotice } from "@/components/admin/admin-icons";
import { useAuth } from "@/components/auth/auth-context";
import { useLoginBoot } from "@/components/auth/login-boot-context";
import {
  hasPrivilegeAvatarRing,
  UserAvatar,
} from "@/components/auth/user-avatar";
import { useChromeBodyNav } from "@/components/layout/chrome-body-nav-context";
import { HeaderLogo } from "@/components/layout/header-logo";
import { useProfileEnter } from "@/components/layout/profile-enter-context";
import { ProfileHeaderModes } from "@/components/layout/profile-header-modes";
import { OwnerVerifyModal } from "@/components/profile/owner-verify-modal";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { fetchReservationChatHeaderNotice } from "@/data/reservation-request-client";
import {
  labelForHeaderChatNotice,
  type HeaderChatNotice,
} from "@/domain/header-chat-notices";
import {
  DEFAULT_PROFILE_HEADER_MODE,
  profileHeaderModesForUser,
  type ProfileHeaderMode,
} from "@/domain/profile-header-modes";
import {
  isProfilePath,
  isOwnerPath,
  ownerSubBackPath,
  routes,
} from "@/lib/routes";

const CHAT_NOTICE_POLL_MS = 5_000;

const HEADER_ICON_CLASS = "h-[1.65rem] w-[1.65rem]";
const OWNER_VERIFY_QUERY = "ownerVerify";

function profileModeForPath(pathname: string): ProfileHeaderMode {
  if (pathname === routes.profileSymbol) {
    return "symbol";
  }
  if (pathname === routes.profileCalendar) {
    return "calendar";
  }
  if (pathname === routes.profileInfo || pathname === routes.profileBookmark) {
    return "setting";
  }
  if (pathname === routes.profileStaff) {
    return "cowork";
  }
  if (
    pathname === routes.profileProfit ||
    pathname.startsWith(`${routes.profileProfit}/`)
  ) {
    return "profit";
  }
  return DEFAULT_PROFILE_HEADER_MODE;
}

function isProfileSettingsPath(pathname: string): boolean {
  return (
    pathname === routes.profileInfo || pathname === routes.profileBookmark
  );
}

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { bumpLoginBoot } = useLoginBoot();
  const { user, isLoggedIn, isReady } = useAuth();
  const { activeChat, endChat, startChat } = useReservationChat();
  const { headerEntering, completeHeaderEnter } = useProfileEnter();
  const { beginChromeBodyNav } = useChromeBodyNav();
  const onProfile = isProfilePath(pathname);
  const onOwner = isOwnerPath(pathname);
  const onProfileSettings = isProfileSettingsPath(pathname);
  const onProfileChrome = onProfile || onOwner;
  const needsOwnerVerify = Boolean(
    isLoggedIn && user?.canOwnerVerify && !user?.ownerVerified,
  );
  const [chatNotice, setChatNotice] = useState<HeaderChatNotice | null>(null);
  const profileModes = user ? profileHeaderModesForUser(user) : [];
  const [profileMode, setProfileMode] = useState<ProfileHeaderMode>(
    DEFAULT_PROFILE_HEADER_MODE,
  );
  const [ownerVerifyOpen, setOwnerVerifyOpen] = useState(false);

  useEffect(() => {
    if (!isLoggedIn || !user || onProfileChrome || activeChat) {
      setChatNotice(null);
      return;
    }

    let cancelled = false;

    async function refreshChatNotice() {
      const result = await fetchReservationChatHeaderNotice();
      if (cancelled) {
        return;
      }
      if (!result.ok || !result.notice) {
        setChatNotice(null);
        return;
      }
      setChatNotice(result.notice);
    }

    void refreshChatNotice();
    const timer = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      void refreshChatNotice();
    }, CHAT_NOTICE_POLL_MS);

    function onFocus() {
      void refreshChatNotice();
    }
    function onVisible() {
      if (!document.hidden) {
        void refreshChatNotice();
      }
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isLoggedIn, user, onProfileChrome, activeChat]);

  useEffect(() => {
    if (!onProfile) {
      return;
    }
    if (searchParams.get(OWNER_VERIFY_QUERY) === "1") {
      // Defer so we don't sync-set state from the effect body (lint + paint).
      const timer = window.setTimeout(() => {
        setProfileMode("lock");
        setOwnerVerifyOpen(true);
        router.replace(routes.profile);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (!ownerVerifyOpen) {
      const timer = window.setTimeout(() => {
        setProfileMode(profileModeForPath(pathname));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [onProfile, searchParams, router, ownerVerifyOpen, pathname]);

  function openInitialLogin() {
    bumpLoginBoot();
    if (pathname !== routes.login) {
      router.push(routes.login);
    }
  }

  function leaveProfile() {
    beginChromeBodyNav(routes.spaceList);
    router.replace(routes.spaceList);
  }

  /**
   * 사장님페이지: always land on the store home. Draft/incomplete stores are
   * guided there ("매장 정보를 작성하세요." CTA), so no pre-fetch routing.
   * Profile header stays; replace so owner routes don't sit under profile
   * in history (X = pre-profile).
   */
  function enterOwnerPage() {
    beginChromeBodyNav(routes.owner);
    router.replace(routes.owner);
  }

  function handleProfileModeSelect(mode: ProfileHeaderMode) {
    setProfileMode(mode);
    if (mode === "symbol") {
      beginChromeBodyNav(routes.profileSymbol);
      router.push(routes.profileSymbol);
      return;
    }
    if (mode === "calendar") {
      beginChromeBodyNav(routes.profileCalendar);
      router.push(routes.profileCalendar);
      return;
    }
    if (mode === "setting") {
      // Unified 내 정보 page (profile + 단골집). No sub-mode row / animation.
      beginChromeBodyNav(routes.profile);
      router.push(routes.profile);
      return;
    }
    if (mode === "lock") {
      setOwnerVerifyOpen(true);
      return;
    }
    if (mode === "admin") {
      beginChromeBodyNav(routes.admin);
      router.push(routes.admin);
      return;
    }
    if (mode === "manager") {
      enterOwnerPage();
      return;
    }
    if (mode === "cowork") {
      beginChromeBodyNav(routes.profileStaff);
      router.push(routes.profileStaff);
      return;
    }
    if (mode === "profit") {
      beginChromeBodyNav(routes.profileProfit);
      router.push(routes.profileProfit);
      return;
    }
  }

  // 사장님 하부 화면: 예외 날짜 지정 → 예외일 목록, 그 외 → 매장 홈.
  const ownerBackHref = ownerSubBackPath(pathname);

  return (
    <header
      className={`relative z-50 shrink-0 ${
        headerEntering ? "profile-header-enter" : ""
      }`}
      onAnimationEnd={(event) => {
        if (!headerEntering) {
          return;
        }
        if (event.target !== event.currentTarget) {
          return;
        }
        completeHeaderEnter();
      }}
    >
      <div
        className={`flex h-[4.5rem] w-full items-center justify-between border-b border-rsvd-border px-4 ${
          onProfileChrome ? "bg-rsvd-bg" : "bg-rsvd-surface"
        }`}
      >
        <div
          className={`flex h-10 min-w-0 items-center ${
            onProfileChrome ? "overflow-hidden" : ""
          }`}
        >
          {onProfileChrome && isLoggedIn && user ? (
            <ProfileHeaderModes
              modes={profileModes}
              selected={
                onOwner
                  ? "manager"
                  : onProfileSettings
                    ? "setting"
                    : profileMode
              }
              onSelect={handleProfileModeSelect}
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
          ) : chatNotice ? (
            <button
              type="button"
              onClick={() => {
                const notice = chatNotice;
                setChatNotice(null);
                // Same as profile → calendar symbol: open reservation list.
                if (notice.kind === "upcoming_favorite_reservations") {
                  beginChromeBodyNav(routes.profileCalendar);
                  router.push(routes.profileCalendar);
                  return;
                }
                // Applicant “{닉} 메세지 도착” → reservation-chat list (not deep link).
                if (
                  notice.kind === "messages" &&
                  (!notice.target || !notice.target.asOwner)
                ) {
                  beginChromeBodyNav(routes.profileSymbol);
                  router.push(routes.profileSymbol);
                  return;
                }
                if (notice.target) {
                  startChat({
                    spaceId: notice.target.spaceId,
                    spaceName: notice.target.spaceName,
                    asOwner: notice.target.asOwner,
                    guestEmail: notice.target.guestEmail,
                    applicantNickname: notice.target.asOwner
                      ? notice.target.senderNickname
                      : user?.nickname || notice.target.senderNickname,
                    fromDashboard: true,
                  });
                  router.push(routes.spaceDetail(notice.target.spaceId));
                  return;
                }
                beginChromeBodyNav(routes.profileSymbol);
                router.push(routes.profileSymbol);
              }}
              className="owner-verify-notice inline-flex h-10 min-w-0 max-w-full items-center gap-1.5 text-left text-sm font-normal text-rsvd-text"
              aria-label={labelForHeaderChatNotice(chatNotice)}
            >
              <IconNotice className="h-4 w-4 shrink-0" />
              <span className="min-w-0 truncate">
                {labelForHeaderChatNotice(chatNotice)}
              </span>
            </button>
          ) : (
            <HeaderLogo />
          )}
        </div>

        <nav className="ml-auto flex h-10 min-w-0 items-center">
          {activeChat ? (
            <button
              type="button"
              aria-label={
                activeChat.returnPath || activeChat.fromDashboard
                  ? "이전 화면으로 돌아가기"
                  : "예약챗 닫기"
              }
              onClick={() => {
                const returnPath =
                  activeChat.returnPath?.trim() ||
                  (activeChat.fromDashboard ? routes.profileSymbol : "");
                endChat();
                if (returnPath) {
                  router.replace(returnPath);
                }
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
            >
              <HeaderActionIcon
                asBack={Boolean(
                  activeChat.returnPath?.trim() || activeChat.fromDashboard,
                )}
              />
            </button>
          ) : ownerBackHref ? (
            <button
              type="button"
              aria-label="이전 화면으로 돌아가기"
              onClick={() => {
                beginChromeBodyNav(ownerBackHref);
                router.replace(ownerBackHref);
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rsvd-text transition hover:bg-rsvd-tint"
            >
              <HeaderActionIcon asBack />
            </button>
          ) : onProfileChrome ? (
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
              href={routes.profileSymbol}
              aria-label="프로필"
              onClick={() => {
                beginChromeBodyNav(routes.profileSymbol);
              }}
              className="inline-flex h-10 max-w-[11rem] items-center gap-2 rounded-full"
            >
              <span
                className={`min-w-0 truncate text-sm font-normal text-rsvd-text ${
                  hasPrivilegeAvatarRing(user) ? "-translate-x-[3px]" : ""
                }`}
              >
                {user.nickname}
              </span>
              <UserAvatar user={user} />
            </Link>
          ) : !isReady ? (
            // Auth unresolved and nothing cached: hold the avatar footprint so
            // the profile button doesn't jump the header when it arrives.
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 shrink-0 rounded-full bg-rsvd-tint"
            />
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
