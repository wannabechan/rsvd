"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { useProfileEnter } from "@/components/layout/profile-enter-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationChatRoomTitle } from "@/components/reservation-chat/reservation-chat-room-title";
import {
  clearReservationChatThread,
  listGuestReservationChatDashboardItems,
  syncSubmittedGuestReservationRequests,
  writeReservationChatThread,
} from "@/data/reservation-chat-client";
import {
  fetchGuestReservationRequestThreads,
  fetchOwnerReservationRequestThreads,
} from "@/data/reservation-request-client";
import { normalizeEmail } from "@/domain/auth";
import { listUnreadPeerMessagesFromThread } from "@/domain/header-chat-notices";
import {
  hasUnreadReservationMessaging,
  reservationChatDashboardPreviewPrefix,
  reservationChatDashboardRoomTitle,
  reservationChatPreviewFromMessage,
  sortReservationChatDashboardItems,
  type ReservationChatDashboardItem,
} from "@/domain/reservation-chat";
import { reviveReservationChatThread } from "@/domain/reservation-chat-persistence";
import {
  isReservationRequestAwaitingOwnerDecision,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";
import { routes } from "@/lib/routes";

export function ReservationChatDashboard() {
  const router = useRouter();
  const { showProfileBody } = useProfileEnter();
  const { user, isReady, isLoggedIn } = useAuth();
  const { startChat } = useReservationChat();
  const [items, setItems] = useState<ReservationChatDashboardItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!user?.email) {
        setItems([]);
        setLoading(false);
        return;
      }

      setLoading(true);

      const viewerEmail = normalizeEmail(user.email);

      // Own-space clear, guest sync, and owner inbox are independent — overlap them.
      const ownedSpaceTask = (async () => {
        if (!(user.ownerVerified || user.canOwnerVerify)) {
          return "";
        }
        try {
          const ownerResponse = await fetch("/api/owner/space", {
            credentials: "same-origin",
            cache: "no-store",
          });
          const ownerData = (await ownerResponse.json()) as {
            ok?: boolean;
            space?: { id?: string };
          };
          if (
            ownerResponse.ok &&
            ownerData.ok &&
            typeof ownerData.space?.id === "string"
          ) {
            clearReservationChatThread(user.email, ownerData.space.id);
            return ownerData.space.id;
          }
        } catch {
          // Ignore — Redis repair still clears server-side self chats.
        }
        return "";
      })();

      const syncTask = syncSubmittedGuestReservationRequests({
        email: user.email,
        nickname: user.nickname ?? "",
      });

      const guestThreadsTask = fetchGuestReservationRequestThreads();
      const ownerThreadsTask = user.ownerVerified
        ? fetchOwnerReservationRequestThreads()
        : Promise.resolve(null);

      const [ownedSpaceId, , guestResult, ownerResult] = await Promise.all([
        ownedSpaceTask,
        syncTask,
        guestThreadsTask,
        ownerThreadsTask,
      ]);
      if (cancelled) {
        return;
      }

      const merged = new Map<string, ReservationChatDashboardItem>();

      // Server guest inbox is source of truth (localStorage alone can be empty
      // after device switch / cache clear while Redis still has the thread).
      if (guestResult.ok) {
        for (const request of guestResult.requests) {
          if (ownedSpaceId && request.spaceId === ownedSpaceId) {
            continue;
          }
          const item = guestDashboardItemFromRequest(request);
          if (!item) {
            continue;
          }
          const stored = reviveReservationChatThread(request.thread);
          if (stored) {
            writeReservationChatThread(user.email, {
              ...stored,
              ownerDecision:
                request.ownerDecision ?? stored.ownerDecision ?? null,
            });
          }
          merged.set(item.id, item);
        }
      }

      // Keep in-progress local-only threads that are not yet on the server.
      const localGuestItems = listGuestReservationChatDashboardItems(
        user.email,
      ).filter((item) => !ownedSpaceId || item.spaceId !== ownedSpaceId);
      for (const item of localGuestItems) {
        if (!merged.has(item.id)) {
          merged.set(item.id, item);
        }
      }

      if (ownerResult?.ok) {
        for (const request of ownerResult.requests) {
          // Hide self-chats (guest === store admin).
          if (normalizeEmail(request.guestEmail) === viewerEmail) {
            continue;
          }
          const messages = request.thread.messages ?? [];
          const lastMessage = messages[messages.length - 1];
          const lastMessageAt =
            (typeof lastMessage?.createdAt === "string" &&
              lastMessage.createdAt) ||
            request.thread.lastActivityAt ||
            request.requestedAt;
          const preview = reservationChatPreviewFromMessage({
            text:
              typeof lastMessage?.text === "string" ? lastMessage.text : "",
            showReservationSummary: Boolean(
              lastMessage?.showReservationSummary,
            ),
            showReservationConfirmedSummary: Boolean(
              lastMessage?.showReservationConfirmedSummary,
            ),
          });
          const mappedMessages = messages.map((message) => ({
            role: typeof message.role === "string" ? message.role : "",
            createdAt:
              typeof message.createdAt === "string" ? message.createdAt : "",
            text: typeof message.text === "string" ? message.text : "",
            showReservationConfirmedSummary: Boolean(
              message.showReservationConfirmedSummary,
            ),
          }));
          const unreadPeerCount = listUnreadPeerMessagesFromThread({
            messages: mappedMessages,
            peerRole: "guest",
            lastReadAt: request.ownerLastReadAt ?? request.ownerSeenAt,
            spaceId: request.spaceId,
            spaceName: request.spaceName,
            asOwner: true,
            guestEmail: request.guestEmail,
            senderNickname: request.guestNickname,
          }).length;
          const hasUnreadMessaging = hasUnreadReservationMessaging({
            messages: mappedMessages,
            peerRole: "guest",
            lastReadAt: request.ownerLastReadAt ?? request.ownerSeenAt,
            ownerDecision: request.ownerDecision,
          });
          const awaiting = isReservationRequestAwaitingOwnerDecision(request);
          // Pre-approve unread only → “새 예약”. Post-approve (incl. after
          // session end) stays on hasUnreadMessaging → “새 메세지”.
          const hasUnread =
            !hasUnreadMessaging &&
            request.ownerDecision !== "approved" &&
            ((!request.ownerSeenAt && awaiting) ||
              (awaiting && unreadPeerCount > 0));
          const item: ReservationChatDashboardItem = {
            id: `owner:${request.id}`,
            spaceId: request.spaceId,
            spaceName: request.spaceName,
            lastMessageAt,
            lastMessagePreview: preview,
            asOwner: true,
            guestEmail: request.guestEmail,
            guestNickname: request.guestNickname,
            hasUnread,
            hasUnreadMessaging,
            isPendingDecision: awaiting,
          };
          const existing = merged.get(item.id);
          if (
            !existing ||
            Date.parse(item.lastMessageAt) >= Date.parse(existing.lastMessageAt)
          ) {
            merged.set(item.id, item);
          }
        }
      }

      if (cancelled) {
        return;
      }
      setItems(sortReservationChatDashboardItems([...merged.values()]));
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [user?.email, user?.ownerVerified]);

  if (!isReady || !isLoggedIn || !showProfileBody) {
    return (
      <div className="flex flex-1 flex-col px-4 py-10">
        <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface">
      {loading ? (
        <div className="px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">
            아직 생성된 예약챗이 없습니다.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-rsvd-border overflow-y-auto">
          {items.map((item) => {
            const previewPrefix = reservationChatDashboardPreviewPrefix(item);
            const applicantNickname =
              item.guestNickname ||
              (!item.asOwner ? user?.nickname || "" : "") ||
              "손님";
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    startChat({
                      spaceId: item.spaceId,
                      spaceName: item.spaceName,
                      asOwner: item.asOwner,
                      guestEmail: item.guestEmail,
                      applicantNickname: item.asOwner
                        ? item.guestNickname || ""
                        : user?.nickname || "",
                      fromDashboard: true,
                    });
                    router.push(routes.spaceDetail(item.spaceId));
                  }}
                  className="flex w-full flex-col gap-1 bg-rsvd-surface px-4 py-3.5 text-left transition hover:bg-rsvd-bg"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p
                      className="min-w-0 flex-1 text-sm font-medium text-rsvd-text"
                      aria-label={reservationChatDashboardRoomTitle(
                        item.spaceName,
                        applicantNickname,
                      )}
                    >
                      <ReservationChatRoomTitle
                        applicantNickname={applicantNickname}
                        spaceName={item.spaceName}
                      />
                    </p>
                    <time
                      className="shrink-0 text-[0.7rem] text-rsvd-text-muted"
                      dateTime={item.lastMessageAt}
                    >
                      {formatDashboardTime(item.lastMessageAt)}
                    </time>
                  </div>
                  <p className="min-w-0 truncate text-xs text-rsvd-text-muted">
                    {previewPrefix ? (
                      <span className="rsvd-status-blink text-rsvd-danger">
                        {previewPrefix}
                      </span>
                    ) : null}
                    <span>{item.lastMessagePreview}</span>
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function guestDashboardItemFromRequest(
  request: ReservationRequestRecord,
): ReservationChatDashboardItem | null {
  const stored = reviveReservationChatThread(request.thread);
  const messages = stored?.messages ?? [];
  if (messages.length === 0 && !(request.thread.messages?.length > 0)) {
    return null;
  }
  const lastStored = messages[messages.length - 1];
  const rawMessages = request.thread.messages ?? [];
  const lastRaw = rawMessages[rawMessages.length - 1];
  const lastMessageAt =
    lastStored?.createdAt.toISOString() ||
    (typeof lastRaw?.createdAt === "string" ? lastRaw.createdAt : "") ||
    request.thread.lastActivityAt ||
    request.requestedAt;
  const mappedMessages = (
    messages.length > 0
      ? messages.map((message) => ({
          role: message.role,
          createdAt: message.createdAt.toISOString(),
          text: message.text,
          showReservationConfirmedSummary:
            message.showReservationConfirmedSummary,
        }))
      : rawMessages.map((message) => ({
          role: typeof message.role === "string" ? message.role : "",
          createdAt:
            typeof message.createdAt === "string" ? message.createdAt : "",
          text: typeof message.text === "string" ? message.text : "",
          showReservationConfirmedSummary: Boolean(
            message.showReservationConfirmedSummary,
          ),
        }))
  );
  const decision = request.ownerDecision ?? stored?.ownerDecision ?? null;
  const hasUnreadMessaging = hasUnreadReservationMessaging({
    messages: mappedMessages,
    peerRole: "restaurant",
    lastReadAt: request.guestLastReadAt,
    ownerDecision: decision,
  });
  const unreadPeerCount = listUnreadPeerMessagesFromThread({
    messages: mappedMessages,
    peerRole: "restaurant",
    lastReadAt: request.guestLastReadAt,
    spaceId: request.spaceId,
    spaceName: request.spaceName,
    asOwner: false,
    guestEmail: request.guestEmail,
    senderNickname: request.spaceName,
  }).length;
  const previewSource = lastStored
    ? {
        text: lastStored.text,
        showReservationSummary: lastStored.showReservationSummary,
        showReservationConfirmedSummary:
          lastStored.showReservationConfirmedSummary,
      }
    : {
        text: typeof lastRaw?.text === "string" ? lastRaw.text : "",
        showReservationSummary: Boolean(lastRaw?.showReservationSummary),
        showReservationConfirmedSummary: Boolean(
          lastRaw?.showReservationConfirmedSummary,
        ),
      };

  return {
    id: `guest:${request.spaceId}`,
    spaceId: request.spaceId,
    spaceName: request.spaceName,
    lastMessageAt,
    lastMessagePreview: reservationChatPreviewFromMessage(previewSource),
    asOwner: false,
    guestNickname:
      stored?.applicantNickname.trim() ||
      request.guestNickname ||
      undefined,
    hasUnreadMessaging,
    hasUnread:
      !hasUnreadMessaging &&
      decision !== "approved" &&
      unreadPeerCount > 0,
    isPendingDecision: isReservationRequestAwaitingOwnerDecision(request),
  };
}

function formatDashboardTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
