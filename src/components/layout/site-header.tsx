"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
import {
  PROFILE_OWNER_PRIMARY_MS,
  ProfileHeaderModes,
  profileOwnerSubChoreographyMs,
  profileSubItems,
  type ProfileOwnerAnim,
} from "@/components/layout/profile-header-modes";
import { useOwnerExit } from "@/components/owner/owner-exit-context";
import { OwnerVerifyModal } from "@/components/profile/owner-verify-modal";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { fetchReservationChatHeaderNotice } from "@/data/reservation-request-client";
import { fetchProfileLikedCount } from "@/data/profile-liked-client";
import {
  isOwnerSpaceInfoComplete,
  type AdminSpace,
} from "@/domain/admin-space";
import {
  labelForHeaderChatNotice,
  type HeaderChatNotice,
} from "@/domain/header-chat-notices";
import {
  DEFAULT_PROFILE_HEADER_MODE,
  defaultSettingPageModeForLikedCount,
  profileHeaderModesForUser,
  type ProfileHeaderMode,
  type SettingPageMode,
} from "@/domain/profile-header-modes";
import {
  isProfilePath,
  isOwnerPath,
  ownerSubBackPath,
  routes,
  settingModeForPath,
  settingPathForMode,
} from "@/lib/routes";

const OWNER_LANDING_FETCH_MS = 1500;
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
  return DEFAULT_PROFILE_HEADER_MODE;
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
  const { setLeaveHandler } = useOwnerExit();
  const onProfile = isProfilePath(pathname);
  const onOwner = isOwnerPath(pathname);
  const settingMode = settingModeForPath(pathname);
  const onSetting = settingMode !== null;
  const onProfileChrome = onProfile || onOwner;
  const needsOwnerVerify = Boolean(
    isLoggedIn && user?.canOwnerVerify && !user?.ownerVerified,
  );
  const [chatNotice, setChatNotice] = useState<HeaderChatNotice | null>(null);
  // 단골 등록 매장이 1개 이상이면 설정 진입 기본값이 하트(북마크).
  const [settingDefaultMode, setSettingDefaultMode] =
    useState<SettingPageMode>("info");
  const settingDefaultModeRef = useRef<SettingPageMode>("info");
  const profileModes = user ? profileHeaderModesForUser(user) : [];
  const [profileMode, setProfileMode] = useState<ProfileHeaderMode>(
    DEFAULT_PROFILE_HEADER_MODE,
  );
  const [ownerVerifyOpen, setOwnerVerifyOpen] = useState(false);
  const [ownerAnim, setOwnerAnim] = useState<ProfileOwnerAnim>("idle");
  // Hold destination mode during expand so route settle doesn't reselect mid-anim.
  const [ownerModeHold, setOwnerModeHold] = useState<string | null>(null);
  const ownerLandingBusyRef = useRef(false);
  const animTimersRef = useRef<number[]>([]);
  // Mirrors for timer callbacks: they must know whether the route has
  // settled before ending the expand animation.
  const ownerModeHoldRef = useRef<string | null>(null);
  const settingModeRef = useRef<string | null>(null);
  const ownerAnimRef = useRef<ProfileOwnerAnim>("idle");
  const ownerExpandSettledRef = useRef(false);

  function clearAnimTimers() {
    for (const id of animTimersRef.current) {
      window.clearTimeout(id);
    }
    animTimersRef.current = [];
  }

  function finishOwnerExpand() {
    if (ownerExpandSettledRef.current || ownerAnimRef.current !== "to-owner-2") {
      return;
    }
    ownerExpandSettledRef.current = true;
    clearAnimTimers();
    // Drop animation class only after paint of the final keyframe — avoids a
    // WebKit flash when removing `animation` while fill-mode still applies.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (ownerAnimRef.current !== "to-owner-2") {
          return;
        }
        setOwnerAnim("idle");
      });
    });
  }

  useEffect(() => {
    ownerAnimRef.current = ownerAnim;
  }, [ownerAnim]);

  useEffect(() => {
    ownerModeHoldRef.current = ownerModeHold;
  }, [ownerModeHold]);

  useEffect(() => {
    settingModeRef.current = settingMode;
  }, [settingMode]);

  useEffect(() => {
    if (ownerModeHold && settingMode === ownerModeHold) {
      setOwnerModeHold(null);
      // The route has settled — safe to end the expand now (double-rAF
      // inside guarantees the final keyframe painted first).
      finishOwnerExpand();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingMode, ownerModeHold]);

  useEffect(() => {
    if (!isLoggedIn || !user) {
      return;
    }
    let cancelled = false;
    void fetchProfileLikedCount().then((result) => {
      if (cancelled) {
        return;
      }
      settingDefaultModeRef.current = defaultSettingPageModeForLikedCount(
        result.ok ? result.likedCount : 0,
      );
      setSettingDefaultMode(settingDefaultModeRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, user]);

  useEffect(() => {
    return () => {
      clearAnimTimers();
    };
  }, []);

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
      void refreshChatNotice();
    }, CHAT_NOTICE_POLL_MS);

    function onFocus() {
      void refreshChatNotice();
    }
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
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
    if (!ownerVerifyOpen && ownerAnim === "idle") {
      const timer = window.setTimeout(() => {
        setProfileMode(profileModeForPath(pathname));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [onProfile, searchParams, router, ownerVerifyOpen, ownerAnim, pathname]);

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

  /** 사장님페이지: profile header stays; landing is 매장 홈 (draft → 매장정보 수정). */
  function enterOwnerPage() {
    if (ownerAnim !== "idle" || ownerLandingBusyRef.current) {
      return;
    }
    ownerLandingBusyRef.current = true;
    // Clear profile body immediately; dest may switch to 수정 after landing fetch.
    beginChromeBodyNav(routes.owner);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, OWNER_LANDING_FETCH_MS);

    void (async () => {
      let dest: string = routes.owner;
      if (user?.email) {
        try {
          const response = await fetch("/api/owner/space", {
            credentials: "same-origin",
            signal: controller.signal,
          });
          const data = (await response.json()) as {
            ok: boolean;
            space?: AdminSpace;
          };
          if (
            response.ok &&
            data.ok &&
            data.space &&
            !isOwnerSpaceInfoComplete(data.space)
          ) {
            dest = routes.ownerEdit;
          }
        } catch {
          // Abort / network → home.
        }
      }
      window.clearTimeout(timeoutId);
      ownerLandingBusyRef.current = false;
      beginChromeBodyNav(dest);
      // replace so owner routes don't sit under profile in history (X = pre-profile).
      router.replace(dest);
    })();
  }

  /** 설정 symbol folds out its sub buttons (info / bookmark). */
  function enterSettingChrome() {
    if (ownerAnim !== "idle") {
      return;
    }
    clearAnimTimers();
    ownerExpandSettledRef.current = false;
    setOwnerModeHold(null);
    setOwnerAnim("to-owner-1");
    const defaultMode = settingDefaultModeRef.current;
    const dest = settingPathForMode(defaultMode);
    // Clear profile body immediately.
    beginChromeBodyNav(dest);

    const t1 = window.setTimeout(() => {
      // Pin selection before expand + replace so path settle doesn't redraw.
      setOwnerModeHold(defaultMode);
      setOwnerAnim("to-owner-2");
      beginChromeBodyNav(dest);
      // replace so setting routes don't sit under profile in history (X = pre-profile).
      router.replace(dest);
      // Fallback if animationend is skipped (tab background / reduced motion).
      // Only finish once the route has settled — ending it earlier can
      // flash the old mode while the redraw is still pending. When the
      // route arrives, the settle hook above finishes the expand.
      const choreographyMs =
        profileOwnerSubChoreographyMs(profileSubItems().length);
      const t2 = window.setTimeout(() => {
        if (
          ownerModeHoldRef.current &&
          settingModeRef.current !== ownerModeHoldRef.current
        ) {
          return;
        }
        finishOwnerExpand();
      }, choreographyMs);
      animTimersRef.current.push(t2);
      // Safety net: a route that never settles must not wedge the header.
      const t3 = window.setTimeout(() => {
        finishOwnerExpand();
      }, choreographyMs + 5000);
      animTimersRef.current.push(t3);
    }, PROFILE_OWNER_PRIMARY_MS);
    animTimersRef.current.push(t1);
  }

  const leaveOwnerToProfileSettings = useCallback(() => {
    const anim = ownerAnimRef.current;
    if (
      anim === "to-owner-1" ||
      anim === "to-profile-1" ||
      anim === "to-profile-2"
    ) {
      return;
    }
    clearAnimTimers();
    ownerExpandSettledRef.current = false;
    setOwnerModeHold(null);
    setOwnerAnim("to-profile-1");
    beginChromeBodyNav(routes.profileSymbol);
    // Wait for rightmost→anchor fold (last delay = modes.length * stagger).
    const collapseMs = profileOwnerSubChoreographyMs(
      profileSubItems().length,
    );
    const t1 = window.setTimeout(() => {
      setProfileMode(DEFAULT_PROFILE_HEADER_MODE);
      router.replace(routes.profileSymbol);
      setOwnerAnim("to-profile-2");
      // Only go idle once the route has settled (left the setting group);
      // going idle early can reselect the old mode for a frame.
      const t2 = window.setTimeout(() => {
        if (settingModeRef.current !== null) {
          return;
        }
        setOwnerAnim("idle");
      }, PROFILE_OWNER_PRIMARY_MS);
      animTimersRef.current.push(t2);
      // Safety net if the route never settles.
      const t3 = window.setTimeout(() => {
        setOwnerAnim("idle");
      }, PROFILE_OWNER_PRIMARY_MS + 5000);
      animTimersRef.current.push(t3);
    }, collapseMs);
    animTimersRef.current.push(t1);
  }, [beginChromeBodyNav, router]);

  useEffect(() => {
    setLeaveHandler(leaveOwnerToProfileSettings);
    return () => setLeaveHandler(null);
  }, [leaveOwnerToProfileSettings, setLeaveHandler]);

  function handleProfileModeSelect(mode: ProfileHeaderMode) {
    if (ownerAnim !== "idle") {
      return;
    }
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
      enterSettingChrome();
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
  }

  function handleSubModeSelect(id: string) {
    if (ownerAnim !== "idle") {
      return;
    }
    const dest = settingPathForMode(id as SettingPageMode);
    if (pathname === dest) {
      return;
    }
    beginChromeBodyNav(dest);
    router.replace(dest);
  }

  // Only the 설정 group folds into a sub row; 사장님페이지 keeps the profile row.
  const ownerChromeVisible =
    onSetting || ownerAnim === "to-owner-2" || ownerAnim === "to-profile-1";
  const showBackAction =
    onSetting ||
    ownerAnim === "to-owner-1" ||
    ownerAnim === "to-owner-2" ||
    ownerAnim === "to-profile-1";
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
          onProfileChrome || ownerAnim !== "idle"
            ? "bg-rsvd-bg"
            : "bg-rsvd-surface"
        }`}
      >
        <div
          className={`flex h-10 min-w-0 items-center ${
            // Clip only during profile/owner icon choreography — not HeaderLogo status copy.
            onProfileChrome || ownerAnim !== "idle" ? "overflow-hidden" : ""
          }`}
        >
          {onProfileChrome && isLoggedIn && user ? (
            <ProfileHeaderModes
              modes={profileModes}
              selected={
                ownerChromeVisible
                  ? "setting"
                  : onOwner
                    ? "manager"
                    : profileMode
              }
              onSelect={handleProfileModeSelect}
              subChrome={ownerChromeVisible}
              subSelected={
                ownerModeHold ?? settingMode ?? settingDefaultMode
              }
              onSubSelect={handleSubModeSelect}
              anim={ownerAnim}
              onSubExpandSettled={finishOwnerExpand}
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
          ) : showBackAction ? (
            <button
              type="button"
              aria-label="프로필 설정으로 돌아가기"
              onClick={leaveOwnerToProfileSettings}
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
