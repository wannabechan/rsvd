"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { isSpaceDetailPath } from "@/lib/routes";

export type ActiveReservationChat = {
  spaceId: string;
  spaceName: string;
  /** Reservation applicant nickname for header status copy. */
  applicantNickname?: string;
  /** Owner opens a guest's submitted request thread. */
  asOwner?: boolean;
  guestEmail?: string;
  /** Opened from profile reservation-chat dashboard → header shows back. */
  fromDashboard?: boolean;
  /**
   * When set, header shows back and returns here on dismiss
   * (e.g. profile calendar). Overrides fromDashboard destination.
   */
  returnPath?: string;
  /** Owner/supervisor “관리자 예약 등록” — chip + guest mute. */
  adminRegistered?: boolean;
};

type ReservationChatContextValue = {
  activeChat: ActiveReservationChat | null;
  /** Current space-detail page target for header logo → start chat. */
  detailSpace: ActiveReservationChat | null;
  setDetailSpace: (space: ActiveReservationChat | null) => void;
  startChat: (chat: ActiveReservationChat) => void;
  patchActiveChat: (patch: Partial<ActiveReservationChat>) => void;
  endChat: () => void;
};

const ReservationChatContext = createContext<ReservationChatContextValue | null>(
  null,
);

export function ReservationChatProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [activeChat, setActiveChat] = useState<ActiveReservationChat | null>(null);
  const [detailSpace, setDetailSpace] = useState<ActiveReservationChat | null>(
    null,
  );
  const pendingSpaceIdRef = useRef<string | null>(null);

  const startChat = useCallback((chat: ActiveReservationChat) => {
    pendingSpaceIdRef.current = chat.spaceId;
    setActiveChat(chat);
  }, []);

  const patchActiveChat = useCallback((patch: Partial<ActiveReservationChat>) => {
    setActiveChat((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const endChat = useCallback(() => {
    pendingSpaceIdRef.current = null;
    setActiveChat(null);
  }, []);

  useEffect(() => {
    if (!activeChat) {
      return;
    }

    if (isSpaceDetailPath(pathname, activeChat.spaceId)) {
      pendingSpaceIdRef.current = null;
      return;
    }

    // Keep chat while navigating from the list into the target space page.
    if (pendingSpaceIdRef.current === activeChat.spaceId) {
      return;
    }

    setActiveChat(null);
  }, [activeChat, pathname]);

  const value = useMemo(
    () => ({
      activeChat,
      detailSpace,
      setDetailSpace,
      startChat,
      patchActiveChat,
      endChat,
    }),
    [activeChat, detailSpace, startChat, patchActiveChat, endChat],
  );

  return (
    <ReservationChatContext.Provider value={value}>
      {children}
    </ReservationChatContext.Provider>
  );
}

export function useReservationChat() {
  const context = useContext(ReservationChatContext);

  if (!context) {
    throw new Error("useReservationChat must be used within ReservationChatProvider");
  }

  return context;
}
