"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { useProfileEnter } from "@/components/layout/profile-enter-context";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationChatRoomTitle } from "@/components/reservation-chat/reservation-chat-room-title";
import {
  clearReservationChatThread,
  ensureReservationChatClientWipeOnce,
} from "@/data/reservation-chat-client";
import {
  fetchGuestReservationListRevision,
  fetchGuestReservationRequestThreads,
  fetchOwnerReservationListRevision,
  fetchOwnerReservationRequestThreads,
  fetchReservationChatHeaderNotice,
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
import {
  getOperatorLastReadAt,
  getOperatorSeenAt,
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
  const listRevRef = useRef({ guest: "", owner: "" });
  useEndChromeBodyNavWhen(
    Boolean(isReady && isLoggedIn && showProfileBody && !loading),
  );

  useEffect(() => {
    if (isReady && !isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  useEffect(() => {
    let cancelled = false;
    let initialLoadDone = false;
    let loadInFlight = false;

    async function load(options?: { soft?: boolean }) {
      if (!user?.email) {
        setItems([]);
        setLoading(false);
        return;
      }

      const soft = Boolean(options?.soft) && initialLoadDone;
      if (soft && loadInFlight) {
        return;
      }
      loadInFlight = true;
      try {
        if (!soft) {
          setLoading(true);
        }

      const watchesOwnerList = Boolean(
        user.ownerVerified || user.hasActiveSupervisorDesk,
      );
      // Header notices are off on profile. Hydrate due day-morning /
      // visit-review rows before the first paint and on later polls.
      await fetchReservationChatHeaderNotice();
      if (soft) {
        const [guestRevResult, ownerRevResult] = await Promise.all([
          fetchGuestReservationListRevision(),
          watchesOwnerList
            ? fetchOwnerReservationListRevision()
            : Promise.resolve(null),
        ]);
        const guestRev = guestRevResult.ok ? guestRevResult.rev : "";
        const ownerRev = ownerRevResult?.ok ? ownerRevResult.rev : "";
        if (
          guestRev &&
          guestRev === listRevRef.current.guest &&
          (!watchesOwnerList ||
            (ownerRev && ownerRev === listRevRef.current.owner))
        ) {
          return;
        }
      }

      const viewerEmail = normalizeEmail(user.email);
      // Drop wipe-version local remnants before any list merge / cache write.
      ensureReservationChatClientWipeOnce();

      // Own-space clear and inboxes are independent — overlap them.
      const ownedSpaceTask = (async () => {
        if (!(user.ownerVerified || user.canOwnerVerify)) {
          return new Set<string>();
        }
        try {
          const ownerResponse = await fetch("/api/owner/spaces", {
            credentials: "same-origin",
            cache: "no-store",
          });
          const ownerData = (await ownerResponse.json()) as {
            ok?: boolean;
            spaces?: Array<{ id?: string }>;
          };
          if (ownerResponse.ok && ownerData.ok && Array.isArray(ownerData.spaces)) {
            const ids = ownerData.spaces
              .map((row) => row.id)
              .filter((id): id is string => typeof id === "string");
            for (const id of ids) {
              clearReservationChatThread(user.email, id);
            }
            return new Set(ids);
          }
        } catch {
          // Ignore — Redis repair still clears server-side self chats.
        }
        return new Set<string>();
      })();

      const staffedSpaceTask = (async () => {
        if (!user.hasActiveStaffDesk) {
          return new Set<string>();
        }
        try {
          const response = await fetch("/api/staff/memberships", {
            cache: "no-store",
          });
          const data = (await response.json()) as {
            ok?: boolean;
            memberships?: Array<{ spaceId?: string; status?: string }>;
          };
          if (response.ok && data.ok && Array.isArray(data.memberships)) {
            return new Set(
              data.memberships
                .filter(
                  (row) =>
                    row.status === "active" && typeof row.spaceId === "string",
                )
                .map((row) => row.spaceId as string),
            );
          }
        } catch {
          // Ignore — fallback keeps guest list intact.
        }
        return new Set<string>();
      })();

      const guestThreadsTask = fetchGuestReservationRequestThreads({
        view: "chat",
      });
      const ownerThreadsTask =
        user.ownerVerified || user.hasActiveSupervisorDesk
          ? fetchOwnerReservationRequestThreads({ view: "summary" })
          : Promise.resolve(null);

      const [ownedSpaceIds, staffedSpaceIds, guestResult, ownerResult] =
        await Promise.all([
          ownedSpaceTask,
          staffedSpaceTask,
          guestThreadsTask,
          ownerThreadsTask,
        ]);
      if (cancelled) {
        return;
      }

      const merged = new Map<string, ReservationChatDashboardItem>();

      // Redis guest inbox only (incl. draft threads with system history).
      if (guestResult.ok) {
        for (const request of guestResult.requests) {
          if (
            ownedSpaceIds.has(request.spaceId) ||
            staffedSpaceIds.has(request.spaceId)
          ) {
            continue;
          }
          const item = guestDashboardItemFromRequest(request);
          if (!item) {
            continue;
          }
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
          const isOwnedByViewer = ownedSpaceIds.has(request.spaceId);
          const ownerEmailFallback = isOwnedByViewer ? viewerEmail : undefined;
          const operatorSeenAt = getOperatorSeenAt(
            request,
            viewerEmail,
            ownerEmailFallback,
          );
          const ownerLastRead = getOperatorLastReadAt(
            request,
            viewerEmail,
            ownerEmailFallback,
          );
          const unreadPeerCount = listUnreadPeerMessagesFromThread({
            messages,
            peerRole: "guest",
            lastReadAt: ownerLastRead,
            spaceId: request.spaceId,
            spaceName: request.spaceName,
            asOwner: true,
            guestEmail: request.guestEmail,
            senderNickname: request.guestNickname,
          }).length;
          const hasUnreadMessaging = hasUnreadReservationMessaging({
            messages,
            peerRole: "guest",
            lastReadAt: ownerLastRead,
            ownerDecision: request.ownerDecision,
          });
          const awaiting = isReservationRequestAwaitingOwnerDecision(request);
          // Pre-approve unread only → “새 예약”. Post-approve (incl. after
          // session end) stays on hasUnreadMessaging → “새 메세지”.
          const hasUnread =
            !hasUnreadMessaging &&
            request.ownerDecision !== "approved" &&
            ((!operatorSeenAt && awaiting) ||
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
            adminRegistered: Boolean(
              request.adminRegistered || request.thread.adminRegistered,
            ),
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
      listRevRef.current = {
        guest: guestResult.ok && guestResult.rev ? guestResult.rev : "",
        owner:
          ownerResult?.ok && ownerResult.rev ? ownerResult.rev : listRevRef.current.owner,
      };
      setLoading(false);
      initialLoadDone = true;
      } finally {
        loadInFlight = false;
      }
    }

    void load();

    // Keep “새 메세지” current while sitting on the list (header notices are off on profile).
    const pollTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      void load({ soft: true });
    }, 5_000);

    function onVisible() {
      if (document.hidden) {
        return;
      }
      void load({ soft: true });
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [
    user?.email,
    user?.ownerVerified,
    user?.hasActiveStaffDesk,
    user?.hasActiveSupervisorDesk,
    user?.canOwnerVerify,
    user?.nickname,
  ]);

  if (!isReady || !isLoggedIn || !showProfileBody) {
    return (
      <div className="flex flex-1 flex-col bg-rsvd-surface">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface">
      {loading ? (
        <ChromeBodyLoadingMessage />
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
                      adminRegistered: item.adminRegistered,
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
                        adminRegistered={item.adminRegistered}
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
  // Use persisted rows directly — avoid revive/modernize on every list paint.
  const rawMessages = request.thread.messages ?? [];
  if (rawMessages.length === 0) {
    return null;
  }
  const lastRaw = rawMessages[rawMessages.length - 1];
  const lastMessageAt =
    (typeof lastRaw?.createdAt === "string" && lastRaw.createdAt) ||
    request.thread.lastActivityAt ||
    request.requestedAt;
  const decision =
    request.ownerDecision ?? request.thread.ownerDecision ?? null;
  const hasUnreadMessaging = hasUnreadReservationMessaging({
    messages: rawMessages,
    peerRole: "restaurant",
    lastReadAt: request.guestLastReadAt,
    ownerDecision: decision,
  });
  const unreadPeerCount = listUnreadPeerMessagesFromThread({
    messages: rawMessages,
    peerRole: "restaurant",
    lastReadAt: request.guestLastReadAt,
    spaceId: request.spaceId,
    spaceName: request.spaceName,
    asOwner: false,
    guestEmail: request.guestEmail,
    senderNickname: request.spaceName,
  }).length;

  return {
    id: `guest:${request.spaceId}`,
    spaceId: request.spaceId,
    spaceName: request.spaceName,
    lastMessageAt,
    lastMessagePreview: reservationChatPreviewFromMessage({
      text: typeof lastRaw?.text === "string" ? lastRaw.text : "",
      showReservationSummary: Boolean(lastRaw?.showReservationSummary),
      showReservationConfirmedSummary: Boolean(
        lastRaw?.showReservationConfirmedSummary,
      ),
    }),
    asOwner: false,
    guestNickname:
      (typeof request.thread.applicantNickname === "string" &&
        request.thread.applicantNickname.trim()) ||
      request.guestNickname ||
      undefined,
    hasUnreadMessaging,
    hasUnread:
      !hasUnreadMessaging &&
      decision !== "approved" &&
      unreadPeerCount > 0,
    isPendingDecision: isReservationRequestAwaitingOwnerDecision(request),
    adminRegistered: Boolean(
      request.adminRegistered || request.thread.adminRegistered,
    ),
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
