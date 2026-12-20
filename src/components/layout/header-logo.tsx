"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationChatRoomTitle } from "@/components/reservation-chat/reservation-chat-room-title";
import { isGuestMemoSelfTarget } from "@/domain/guest-memo";
import { reservationChatInProgressLabel } from "@/domain/reservation-chat-in-progress";
import { brandLogos } from "@/lib/brand-assets";
import {
  HEADER_LOGO_HEIGHT,
  HEADER_LOGO_SLOT_WIDTH,
  HEADER_SYMBOL_HEIGHT,
  HEADER_SYMBOL_NUDGE_Y,
} from "@/lib/header-logo-layout";
import { routes } from "@/lib/routes";

const GuestMemoModal = dynamic(
  () =>
    import("@/components/reservation-chat/guest-memo-modal").then(
      (mod) => mod.GuestMemoModal,
    ),
  { ssr: false },
);

const SWAP_INTERVAL_MS = 3000;
const DISSOLVE_MS = 700;
const START_CHAT_LABEL = "을 눌러 예약챗을 시작하세요.";

export function HeaderLogo() {
  const { isLoggedIn, user } = useAuth();
  const { activeChat } = useReservationChat();
  const [showSymbol, setShowSymbol] = useState(false);
  const [memoModalOpen, setMemoModalOpen] = useState(false);
  const isChatActive = Boolean(activeChat);
  const canOpenGuestMemo = Boolean(
    activeChat &&
      activeChat.guestEmail &&
      (activeChat.asOwner || user?.role === "admin") &&
      !isGuestMemoSelfTarget(user?.email, activeChat.guestEmail),
  );
  // Active chat pins the symbol; idle dissolve only when logged out.
  // Space detail matches the list: main logo, no guide copy.
  const pinSymbol = isChatActive;
  const displaySymbol = pinSymbol || (!isLoggedIn && showSymbol);
  const applicantNickname =
    activeChat?.applicantNickname ||
    (!activeChat?.asOwner ? user?.nickname ?? "" : "") ||
    "";
  const statusLabel = activeChat
    ? reservationChatInProgressLabel(applicantNickname, activeChat.spaceName)
    : START_CHAT_LABEL;
  const showStatusLabel = displaySymbol;
  const instantSwap = pinSymbol;

  useEffect(() => {
    if (pinSymbol || isLoggedIn) {
      setShowSymbol(false);
      return;
    }

    setShowSymbol(false);
    const timer = window.setInterval(() => {
      setShowSymbol((current) => !current);
    }, SWAP_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [pinSymbol, isLoggedIn]);

  // Chat title aligns to the same h-10 action row as the back control;
  // idle logo keeps the compact symbol slot + optical nudge.
  const slotStyle = isChatActive
    ? ({ height: "2.5rem", width: HEADER_LOGO_SLOT_WIDTH } as const)
    : ({
        height: HEADER_SYMBOL_HEIGHT,
        width: HEADER_LOGO_SLOT_WIDTH,
      } as const);

  // Absolute title lives in a tiny logo slot (~3.8rem). maxWidth alone does not
  // expand shrink-to-fit — set an explicit width up to the back control (w-10)
  // + gutters, still one line (truncate inside ReservationChatRoomTitle).
  const chatTitleWidth = "min(22rem, calc(100vw - 5.25rem))";
  const visuals: ReactNode = activeChat ? (
    <span
      className={`absolute inset-y-0 left-0 flex items-center overflow-hidden text-sm font-normal leading-none whitespace-nowrap text-rsvd-text-muted ${
        canOpenGuestMemo ? "pointer-events-auto" : "pointer-events-none"
      }`}
      style={{ width: chatTitleWidth, maxWidth: chatTitleWidth }}
    >
      <ReservationChatRoomTitle
        applicantNickname={applicantNickname}
        spaceName={activeChat.spaceName}
        className="text-rsvd-text-muted"
        iconClassName="h-3.5 w-3.5"
        adminRegistered={Boolean(activeChat.adminRegistered)}
        onApplicantClick={
          canOpenGuestMemo ? () => setMemoModalOpen(true) : undefined
        }
      />
    </span>
  ) : (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={brandLogos.main}
        alt="rsvd"
        width={1800}
        height={800}
        className={`absolute top-1/2 left-0 w-auto -translate-y-1/2 transition-opacity ease-in-out ${
          displaySymbol ? "opacity-0" : "opacity-100"
        }`}
        style={{
          height: HEADER_LOGO_HEIGHT,
          transitionDuration: instantSwap ? "0ms" : `${DISSOLVE_MS}ms`,
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={brandLogos.symbol}
        alt=""
        width={800}
        height={800}
        className={`absolute top-1/2 left-0 w-auto transition-opacity ease-in-out ${
          displaySymbol ? "opacity-100" : "opacity-0"
        }`}
        style={{
          height: HEADER_SYMBOL_HEIGHT,
          transform: `translateY(calc(-50% + ${HEADER_SYMBOL_NUDGE_Y}))`,
          transitionDuration: instantSwap ? "0ms" : `${DISSOLVE_MS}ms`,
        }}
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute top-1/2 max-w-[min(16.5rem,calc(100vw-7.5rem))] truncate text-sm font-normal leading-none text-rsvd-text-muted transition-opacity ease-in-out"
        style={{
          left: `calc(${HEADER_SYMBOL_HEIGHT} + 0.4rem)`,
          transform: `translateY(calc(-50% + ${HEADER_SYMBOL_NUDGE_Y}))`,
          opacity: showStatusLabel ? 1 : 0,
          transitionDuration: instantSwap ? "0ms" : `${DISSOLVE_MS}ms`,
        }}
        aria-hidden={!showStatusLabel}
      >
        {statusLabel}
      </span>
    </>
  );

  return (
    <>
      {isChatActive ? (
        <div
          className="relative inline-flex shrink-0 items-center"
          style={slotStyle}
          aria-label={statusLabel}
        >
          {visuals}
        </div>
      ) : (
        <Link
          href={routes.spaceList}
          className="relative inline-flex shrink-0 items-center"
          style={slotStyle}
          aria-label={displaySymbol ? "예약챗 시작하기" : "rsvd 홈"}
        >
          {visuals}
        </Link>
      )}
      {canOpenGuestMemo && activeChat?.guestEmail ? (
        <GuestMemoModal
          open={memoModalOpen}
          spaceId={activeChat.spaceId}
          guestEmail={activeChat.guestEmail}
          guestNickname={applicantNickname}
          currentUserEmail={user?.email ?? ""}
          onClose={() => setMemoModalOpen(false)}
        />
      ) : null}
    </>
  );
}
