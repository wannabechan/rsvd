"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconClose } from "@/components/admin/admin-icons";
import { useAuth } from "@/components/auth/auth-context";
import { ChatSpeakerAvatar } from "@/components/reservation-chat/chat-speaker-avatar";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationContactForm } from "@/components/reservation-chat/reservation-contact-form";
import { ReservationDateCalendar } from "@/components/reservation-chat/reservation-date-calendar";
import { ReservationSummaryCard } from "@/components/reservation-chat/reservation-summary-card";
import {
  ensureReservationChatClientWipeOnce,
  readReservationChatThread,
  writeReservationChatThread,
} from "@/data/reservation-chat-client";
import { fetchProfileAvatarUrls } from "@/data/profile-avatar-client";
import {
  appendApprovedReservationMessage,
  fetchReservationRequestThread,
  fetchSpaceReservationOccupancy,
  saveGuestReservationChatDraft,
  submitGuestReservationCancelFlowStep,
  submitOwnerReservationRejectFlowStep,
  submitOwnerVisitReviewChoice,
  submitReservationOwnerDecision,
  submitReservationRequest,
  syncApprovedReservationMessages,
} from "@/data/reservation-request-client";
import type {
  ReservationOccupancyMap,
  ReservationSlotClosureMap,
} from "@/domain/reservation-availability";
import {
  formatPhoneDisplay,
  isValidPhone,
  normalizeEmail,
} from "@/domain/auth";
import {
  archiveAllReservationCardWidgets,
  archivePastReservationCardWidgets,
  createGuestMessage,
  createGuestReservationCancelFlowMessage,
  createOwnerReservationRejectFlowMessage,
  createReservationCancelMessage,
  createReservationConfirmedSummaryMessage,
  createReservationContactFormMessage,
  createReservationFreeChatOpenMessage,
  createReservationProceedMessage,
  createReservationRequestSentMessage,
  createReservationStartMessage,
  createReservationSummaryMessage,
  createRestaurantMessage,
  filterReservationChatMessagesForViewer,
  hasGuestCancelDoneAfterMessage,
  isApproveFailureSystemMessageId,
  isReservationCancelOrRejectDoneMessageId,
  isReservationMessagingOpen,
  compareChatMessagesByTime,
  formatFreeChatCountdownLabel,
  formatSharedReservationSlotChipLabel,
  isReservationCancelCutoffReached,
  mergeChatMessagesById,
  modernizeReservationChatMessageText,
  OWNER_RESERVATION_REJECT_REASONS,
  RESERVATION_CANCEL_CONFIRM_BUTTON_LABEL,
  RESERVATION_CANCEL_INPUT_PLACEHOLDER,
  RESERVATION_CANCEL_KEEP_BUTTON_LABEL,
  RESERVATION_CANCEL_PROCEED_BUTTON_LABEL,
  RESERVATION_GUEST_PENDING_CANCEL_BUTTON_LABEL,
  RESERVATION_OWNER_APPROVE_BUTTON_LABEL,
  RESERVATION_OWNER_REJECT_BUTTON_LABEL,
  RESERVATION_OWNER_REJECT_PROCEED_BUTTON_LABEL,
  RESERVATION_OWNER_REJECT_INPUT_PLACEHOLDER,
  RESERVATION_OWNER_WAITING_INPUT_PLACEHOLDER,
  RESERVATION_REQUEST_SUBMIT_ERROR,
  reservationSummaryFieldsFromBooking,
  resolveReservationSessionEndedAt,
  stampReservationSummaryOnMessages,
  activeGuestCancelUiStepFromMessages,
  activeOwnerRejectUiStepFromMessages,
  guestCancelPromptStepFromMessageId,
  isReservationChatSelfMessage,
  isReservationSummaryRequestLocked,
  ownerRejectPromptStepFromMessageId,
  ownerRejectReasonFromMessageId,
  shouldEmphasizeReservationRequestSummary,
  speakerLabelFor,
  type ChatMessage,
  type ChatRole,
  type RestaurantSenderRole,
  type GuestReservationCancelFlowKind,
  type OwnerReservationRejectFlowKind,
  type OwnerReservationRejectReason,
} from "@/domain/reservation-chat";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import type { ReservationOwnerDecision } from "@/domain/reservation-request";
import {
  resolveStoreSpeakerAvatarUrl,
  type SpaceItem,
} from "@/domain/space";
import {
  VISIT_REVIEW_CHOICES,
  findVisitReviewChoice,
  slotKeyFromVisitReviewPromptId,
  type VisitReviewChoice,
} from "@/domain/visit-review";
import { brandLogos } from "@/lib/brand-assets";

type ReservationChatPanelProps = {
  space: SpaceItem;
};

/** Near-realtime pull while a submitted reservation chat is open. */
const RESERVATION_CHAT_POLL_MS = 1000;

export function ReservationChatPanel({ space }: ReservationChatPanelProps) {
  const { user } = useAuth();
  const { activeChat, patchActiveChat } = useReservationChat();
  // adminRegistered is also mirrored on ActiveReservationChat for the header chip.
  const viewingAsOwner = Boolean(
    activeChat?.asOwner &&
      activeChat.spaceId === space.id &&
      activeChat.guestEmail,
  );
  const ownerGuestEmail = viewingAsOwner
    ? (activeChat?.guestEmail ?? "")
    : "";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [selectedPartySize, setSelectedPartySize] = useState<number | null>(
    null,
  );
  const [timeConfirmed, setTimeConfirmed] = useState(false);
  const [partyConfirmed, setPartyConfirmed] = useState(false);
  const [contactPhone, setContactPhone] = useState("");
  const [contactConfirmed, setContactConfirmed] = useState(false);
  const [requestSubmitted, setRequestSubmitted] = useState(false);
  const [ownerDecision, setOwnerDecision] =
    useState<ReservationOwnerDecision | null>(null);
  const [adminRegistered, setAdminRegistered] = useState(
    Boolean(activeChat?.adminRegistered),
  );
  const [sessionEndedAt, setSessionEndedAt] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isReservationActive, setIsReservationActive] = useState(false);
  const [threadReady, setThreadReady] = useState(false);
  const [applicantNickname, setApplicantNickname] = useState("");
  const [decisionPending, setDecisionPending] = useState(false);
  const [cancelFlowPending, setCancelFlowPending] = useState(false);
  const [rejectFlowPending, setRejectFlowPending] = useState(false);
  const [visitReviewPending, setVisitReviewPending] = useState(false);
  const [requestSubmitError, setRequestSubmitError] = useState<string | null>(
    null,
  );
  const [occupancy, setOccupancy] = useState<ReservationOccupancyMap>({});
  const [closures, setClosures] = useState<ReservationSlotClosureMap>({});
  const sendingRef = useRef(false);
  const imeComposingRef = useRef(false);
  const ignoreDraftUntilRef = useRef(0);
  /** Keep focus through send-button pointerdown → click on iOS. */
  const retainFocusUntilRef = useRef(0);
  const ownerDecisionRef = useRef<ReservationOwnerDecision | null>(null);
  /** Blocks poll from clearing an optimistic owner approve before Redis lands. */
  const decisionPendingRef = useRef(false);
  /** Blocks poll from clearing requestSubmitted during submit→Redis race. */
  const submitInFlightRef = useRef(false);
  /** Bumped on submit start/end so in-flight polls discard stale snapshots. */
  const pollGenerationRef = useRef(0);
  /** Auto-follow tip only while the user is (or should be) at the bottom. */
  const stickToBottomRef = useRef(true);
  /** Skip onScroll while we programmatically jump to the tip. */
  const ignoreChatListScrollRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);

  useEffect(() => {
    ownerDecisionRef.current = ownerDecision;
  }, [ownerDecision]);

  useEffect(() => {
    decisionPendingRef.current = decisionPending;
  }, [decisionPending]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // New thread entry — pin to bottom until the user scrolls away.
  useEffect(() => {
    stickToBottomRef.current = true;
  }, [space.id, viewingAsOwner, ownerGuestEmail, user?.email]);

  function keepInputFocused() {
    const node = inputRef.current;
    if (!node) {
      return;
    }
    // Soft keyboard usually stays open only if focus never left the field.
    // Re-focus sync + after paint covers React re-render after setDraft("").
    const focus = () => {
      if (document.activeElement === node) {
        return;
      }
      node.focus({ preventScroll: true });
    };
    focus();
    window.requestAnimationFrame(focus);
    window.setTimeout(focus, 0);
  }
  const displayNickname = viewingAsOwner
    ? applicantNickname || "손님"
    : applicantNickname || user?.nickname || "";
  const guestEmail = viewingAsOwner
    ? ownerGuestEmail
    : (user?.email ?? "");
  const restaurantEmail = space.storeAdminEmail?.trim() || "";
  const [guestAvatarUrl, setGuestAvatarUrl] = useState("");
  const [ownerAvatarUrl, setOwnerAvatarUrl] = useState("");
  // Store speaks as the store: its own profile image, else the owner's.
  const restaurantAvatarUrl = resolveStoreSpeakerAvatarUrl(
    space.storeProfileImageUrl,
    ownerAvatarUrl,
  );

  useEffect(() => {
    let cancelled = false;
    const emails = [guestEmail, restaurantEmail];
    void (async () => {
      const urls = await fetchProfileAvatarUrls(emails);
      if (cancelled) {
        return;
      }
      setGuestAvatarUrl(urls[normalizeEmail(guestEmail)] || "");
      setOwnerAvatarUrl(urls[normalizeEmail(restaurantEmail)] || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [guestEmail, restaurantEmail, user?.avatarUrl]);

  useEffect(() => {
    if (!activeChat || activeChat.spaceId !== space.id) {
      return;
    }
    const nick = displayNickname.trim();
    if (!nick || activeChat.applicantNickname === nick) {
      return;
    }
    patchActiveChat({ applicantNickname: nick });
  }, [activeChat, space.id, displayNickname, patchActiveChat]);

  useEffect(() => {
    let cancelled = false;
    setThreadReady(false);

    async function hydrate() {
      if (!user?.email) {
        return;
      }

      ensureReservationChatClientWipeOnce();

      if (viewingAsOwner && ownerGuestEmail) {
        const result = await fetchReservationRequestThread({
          spaceId: space.id,
          guestEmail: ownerGuestEmail,
          asOwner: true,
        });
        if (cancelled) {
          return;
        }
        if (result.ok) {
          const stored = reviveReservationChatThread(result.request.thread);
          const fromRequest =
            result.request.guestNickname?.trim() ||
            stored?.applicantNickname?.trim() ||
            "";
          setApplicantNickname(fromRequest);
          const registered = Boolean(
            result.request.adminRegistered || stored?.adminRegistered,
          );
          setAdminRegistered(registered);
          if (registered !== Boolean(activeChat?.adminRegistered)) {
            patchActiveChat({ adminRegistered: registered });
          }
          if (stored) {
            applyThreadState({
              ...stored,
              applicantNickname:
                fromRequest || stored.applicantNickname || "",
              ownerDecision:
                result.request.ownerDecision ?? stored.ownerDecision ?? null,
            });
            setDraft("");
            setThreadReady(true);
            return;
          }
        }
        setApplicantNickname("");
        resetThreadState();
        setDraft("");
        setThreadReady(true);
        return;
      }

      const guestNick = user.nickname?.trim() || "";
      setApplicantNickname(guestNick);

      // Production source of truth is Redis — do not require localStorage first.
      const serverResult = await fetchReservationRequestThread({
        spaceId: space.id,
        guestEmail: user.email,
      });
      if (cancelled) {
        return;
      }
      if (serverResult.ok) {
        const serverThread = reviveReservationChatThread(
          serverResult.request.thread,
        );
        const registered = Boolean(
          serverResult.request.adminRegistered ||
            serverThread?.adminRegistered,
        );
        setAdminRegistered(registered);
        if (registered !== Boolean(activeChat?.adminRegistered)) {
          patchActiveChat({ adminRegistered: registered });
        }
        if (serverThread && serverThread.messages.length > 0) {
          const nick =
            serverThread.applicantNickname.trim() ||
            serverResult.request.guestNickname?.trim() ||
            guestNick;
          applyThreadState({
            ...serverThread,
            applicantNickname: nick,
            ownerDecision:
              serverResult.request.ownerDecision ??
              serverThread.ownerDecision ??
              null,
            messages: serverThread.messages.map((message) => ({
              ...message,
              text: modernizeReservationChatMessageText(message.text, {
                applicantNickname: nick,
                spaceName: space.name || serverThread.spaceName,
              }),
            })),
          });
          setDraft("");
          setThreadReady(true);
          return;
        }
      }

      // Draft / in-progress only — local cache until the request is submitted.
      const stored = readReservationChatThread(user.email, space.id);
      if (cancelled) {
        return;
      }
      if (stored) {
        const nick = stored.applicantNickname.trim() || guestNick;
        applyThreadState({
          ...stored,
          applicantNickname: nick,
          ownerDecision: stored.ownerDecision ?? null,
          messages: stored.messages.map((message) => ({
            ...message,
            text: modernizeReservationChatMessageText(message.text, {
              applicantNickname: nick,
              spaceName: space.name || stored.spaceName,
            }),
          })),
        });
      } else {
        resetThreadState();
      }
      setDraft("");
      setThreadReady(true);
    }

    function applyThreadState(stored: {
      messages: ChatMessage[];
      selectedDate: string | null;
      selectedTime: string | null;
      selectedPartySize: number | null;
      timeConfirmed: boolean;
      partyConfirmed: boolean;
      contactPhone: string;
      contactConfirmed: boolean;
      requestSubmitted: boolean;
      isReservationActive: boolean;
      applicantNickname?: string;
      ownerDecision?: ReservationOwnerDecision | null;
      sessionEndedAt?: Date | null;
    }) {
      const decision = stored.ownerDecision ?? null;
      const endedAt = resolveReservationSessionEndedAt({
        ownerDecision: decision,
        selectedDate: stored.selectedDate,
        selectedTime: stored.selectedTime,
        sessionEndedAt: stored.sessionEndedAt ?? null,
      });
      setMessages(stored.messages);
      setSelectedDate(stored.selectedDate);
      setSelectedTime(stored.selectedTime);
      setSelectedPartySize(stored.selectedPartySize);
      setTimeConfirmed(stored.timeConfirmed);
      setPartyConfirmed(stored.partyConfirmed);
      setContactPhone(stored.contactPhone);
      setContactConfirmed(stored.contactConfirmed);
      setRequestSubmitted(stored.requestSubmitted);
      setIsReservationActive(stored.isReservationActive);
      setOwnerDecision(decision);
      setSessionEndedAt(endedAt);
      if (stored.applicantNickname?.trim()) {
        setApplicantNickname(stored.applicantNickname.trim());
      }
    }

    function resetThreadState() {
      setMessages([]);
      setSelectedDate(null);
      setSelectedTime(null);
      setSelectedPartySize(null);
      setTimeConfirmed(false);
      setPartyConfirmed(false);
      setContactPhone("");
      setContactConfirmed(false);
      setRequestSubmitted(false);
      setOwnerDecision(null);
      setAdminRegistered(Boolean(activeChat?.adminRegistered));
      setSessionEndedAt(null);
      setIsReservationActive(false);
      if (!viewingAsOwner) {
        setApplicantNickname(user?.nickname ?? "");
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [user?.email, space.id, viewingAsOwner, ownerGuestEmail]);

  useEffect(() => {
    if (!threadReady || !user?.email || viewingAsOwner) {
      return;
    }
    writeReservationChatThread(user.email, {
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt,
      messages,
      selectedDate,
      selectedTime,
      selectedPartySize,
      timeConfirmed,
      partyConfirmed,
      contactPhone,
      contactConfirmed,
      requestSubmitted,
      isReservationActive,
      applicantNickname: displayNickname,
      ownerDecision,
    });

    // System start/stop (and other pre-submit history) counts as a created chat:
    // persist to Redis guest inbox so the list shows it while owner stays quiet.
    if (requestSubmitted || messages.length === 0 || submitInFlightRef.current) {
      return;
    }
    const thread = serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt,
      messages,
      selectedDate,
      selectedTime,
      selectedPartySize,
      timeConfirmed,
      partyConfirmed,
      contactPhone,
      contactConfirmed,
      requestSubmitted: false,
      isReservationActive,
      applicantNickname: displayNickname,
      ownerDecision: null,
    });
    const timer = window.setTimeout(() => {
      void saveGuestReservationChatDraft({
        spaceId: space.id,
        guestNickname: displayNickname,
        thread,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    threadReady,
    user?.email,
    viewingAsOwner,
    space.id,
    space.name,
    messages,
    selectedDate,
    selectedTime,
    selectedPartySize,
    timeConfirmed,
    partyConfirmed,
    contactPhone,
    contactConfirmed,
    requestSubmitted,
    displayNickname,
    isReservationActive,
    ownerDecision,
    sessionEndedAt,
  ]);

  const freeChatCountdownLabel = formatFreeChatCountdownLabel({
    ownerDecision,
    selectedDate,
    selectedTime,
    sessionEndedAt,
    now: new Date(nowMs),
  });
  const freeChatCountdownActive = freeChatCountdownLabel !== null;

  useEffect(() => {
    if (!threadReady || ownerDecision !== "approved" || sessionEndedAt) {
      return;
    }
    const intervalMs = freeChatCountdownActive ? 1_000 : 15_000;
    const timer = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [threadReady, ownerDecision, sessionEndedAt, freeChatCountdownActive]);

  // Near-realtime: pull shared Redis thread while a server-backed chat is open.
  // Owner keeps polling after cancel-done (requestSubmitted false) so a new
  // guest submit can refresh state; guests only poll once submitted.
  useEffect(() => {
    if (!threadReady || !user?.email) {
      return;
    }
    if (!viewingAsOwner && !requestSubmitted) {
      return;
    }
    const guestKey = viewingAsOwner ? ownerGuestEmail : user.email;
    if (!guestKey) {
      return;
    }

    let cancelled = false;
    let lastMarkReadAt = 0;
    let knownRemoteCount = 0;

    async function pullServerThread() {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      // Capture generation before await — submit start/end bumps it to drop stale reads.
      const pollGeneration = pollGenerationRef.current;
      // Read latest decision from state each tick — avoid restarting this effect
      // (and cancelling in-flight pulls) whenever ownerDecision flips.
      const decisionNow = ownerDecisionRef.current;
      // While a request is still awaiting owner decision, guest mark-read full-record
      // writes can race and wipe a concurrent approve. Poll without mark-read then.
      const markReadOnPoll =
        viewingAsOwner ||
        decisionNow === "approved" ||
        decisionNow === "rejected";
      // Mark-read only when new rows appear or every few seconds — keeps
      // “open chat = read” without rewriting Redis on every 1s poll.
      const shouldMarkRead =
        markReadOnPoll &&
        (Date.now() - lastMarkReadAt > 4_000 || knownRemoteCount === 0);
      const result = await fetchReservationRequestThread({
        spaceId: space.id,
        guestEmail: guestKey,
        asOwner: viewingAsOwner,
        markRead: shouldMarkRead,
      });
      if (
        cancelled ||
        !result.ok ||
        pollGeneration !== pollGenerationRef.current
      ) {
        return;
      }
      if (shouldMarkRead) {
        lastMarkReadAt = Date.now();
      }
      const serverThread = reviveReservationChatThread(result.request.thread);
      if (!serverThread) {
        return;
      }
      const viewer = viewingAsOwner ? "owner" : "guest";
      const decision =
        result.request.ownerDecision ?? serverThread.ownerDecision ?? null;
      const registered = Boolean(
        result.request.adminRegistered || serverThread.adminRegistered,
      );
      // Drop counterpart-private cancel/reject mid-wizard rows (and sticky locals).
      const visibleRemoteMessages = filterReservationChatMessagesForViewer(
        serverThread.messages,
        viewer,
        { adminRegistered: registered },
      );
      setAdminRegistered(registered);
      patchActiveChat({ adminRegistered: registered });
      const tipId =
        visibleRemoteMessages[visibleRemoteMessages.length - 1]?.id ?? null;
      const tipIsTerminalDone = isReservationCancelOrRejectDoneMessageId(tipId);
      const hasApproveFailureNotice = visibleRemoteMessages.some((message) =>
        isApproveFailureSystemMessageId(message.id),
      );
      // Guest/owner: accept cancel/reject-done / approve-fail reset while open.
      // Owner needs this too — otherwise decisionPending keeps optimistic
      // "approved" while poll already cleared slot fields after server reset.
      // Skip during guest submit race when Redis still shows the previous tip.
      if (
        !serverThread.requestSubmitted &&
        (tipIsTerminalDone || hasApproveFailureNotice) &&
        !submitInFlightRef.current
      ) {
        applyServerThreadAfterCancel(result.request);
        if (viewingAsOwner) {
          setDecisionPending(false);
        }
        return;
      }
      setOwnerDecision((prev) => {
        // Rebook submit must stay pending — ignore stale approved snapshots mid-flight.
        if (!viewingAsOwner && submitInFlightRef.current) {
          return prev;
        }
        if (decision) {
          return decision;
        }
        // Owner approve in flight: stale pending polls must not clear optimistic decision
        // (that briefly re-shows 거절/승인 buttons). Approve-fail is handled above.
        if (viewingAsOwner && decisionPendingRef.current && prev) {
          return prev;
        }
        // Guest: don't drop a known decision on a stale pre-upsert snapshot.
        if (!viewingAsOwner && prev) {
          return prev;
        }
        return decision;
      });
      // Guest submit sets requestSubmitted locally before Redis upsert lands.
      // Keep true through that race; terminal done is handled above.
      if (viewingAsOwner) {
        setRequestSubmitted(serverThread.requestSubmitted);
      } else {
        setRequestSubmitted((prev) => {
          if (serverThread.requestSubmitted) {
            return true;
          }
          if (!prev || submitInFlightRef.current) {
            return prev;
          }
          return false;
        });
      }
      setIsReservationActive(serverThread.isReservationActive);
      // Trust cleared booking fields after terminal done / approve-fail /
      // idle owner threads; otherwise preserve local values against racey
      // empty snapshots. Skip while submit is in flight.
      if (
        !submitInFlightRef.current &&
        (tipIsTerminalDone ||
          hasApproveFailureNotice ||
          (viewingAsOwner && !serverThread.requestSubmitted))
      ) {
        setSelectedDate(serverThread.selectedDate);
        setSelectedTime(serverThread.selectedTime);
        setSelectedPartySize(serverThread.selectedPartySize);
        setTimeConfirmed(serverThread.timeConfirmed);
        setPartyConfirmed(serverThread.partyConfirmed);
        setContactPhone(
          serverThread.contactPhone
            ? formatPhoneDisplay(serverThread.contactPhone)
            : "",
        );
        setContactConfirmed(serverThread.contactConfirmed);
      } else {
        setSelectedDate((prev) => serverThread.selectedDate ?? prev);
        setSelectedTime((prev) => serverThread.selectedTime ?? prev);
        setSelectedPartySize((prev) =>
          serverThread.selectedPartySize != null
            ? serverThread.selectedPartySize
            : prev,
        );
        setTimeConfirmed((prev) => prev || serverThread.timeConfirmed);
        setPartyConfirmed((prev) => prev || serverThread.partyConfirmed);
        setContactPhone((prev) =>
          serverThread.contactPhone
            ? formatPhoneDisplay(serverThread.contactPhone)
            : prev,
        );
        setContactConfirmed((prev) => prev || serverThread.contactConfirmed);
      }
      const endedAt = resolveReservationSessionEndedAt({
        ownerDecision:
          decision ??
          (viewingAsOwner && decisionPendingRef.current
            ? ownerDecisionRef.current
            : null),
        selectedDate: serverThread.selectedDate,
        selectedTime: serverThread.selectedTime,
        sessionEndedAt: serverThread.sessionEndedAt,
      });
      if (!(viewingAsOwner && decisionPendingRef.current && !decision)) {
        setSessionEndedAt(endedAt);
      }
      const nick =
        serverThread.applicantNickname.trim() ||
        result.request.guestNickname?.trim() ||
        displayNickname;
      if (nick && viewingAsOwner) {
        setApplicantNickname(nick);
      }
      const remoteCount = visibleRemoteMessages.length;
      const grew = remoteCount > knownRemoteCount;
      knownRemoteCount = Math.max(knownRemoteCount, remoteCount);
      const localVisible = filterReservationChatMessagesForViewer(
        messagesRef.current,
        viewer,
        { adminRegistered: registered },
      );
      const localIds = new Set(localVisible.map((message) => message.id));
      const hasNewRemote = visibleRemoteMessages.some(
        (message) => !localIds.has(message.id),
      );
      // Open chat + new rows → follow tip (history scroll-up stays until then).
      if (hasNewRemote || grew) {
        pinChatListToBottom();
      }
      if (grew && !shouldMarkRead) {
        // New peer/system rows arrived — bump watermark without waiting.
        // (While pending, poll itself skips mark-read to avoid approve races.)
        void fetchReservationRequestThread({
          spaceId: space.id,
          guestEmail: guestKey,
          asOwner: viewingAsOwner,
          markRead: true,
        }).then(() => {
          lastMarkReadAt = Date.now();
        });
      }
      setMessages((current) => {
        const visible = filterReservationChatMessagesForViewer(current, viewer, {
          adminRegistered: registered,
        });
        const visibleIds = new Set(visible.map((message) => message.id));
        const remoteHasNew = visibleRemoteMessages.some(
          (message) => !visibleIds.has(message.id),
        );
        // Skip only when remote has nothing new — count/tip alone can miss
        // approve rows when local already held extra structural cards.
        if (
          !remoteHasNew &&
          !grew &&
          visible.length === remoteCount &&
          (remoteCount === 0 ||
            visible[remoteCount - 1]?.id ===
              visibleRemoteMessages[remoteCount - 1]?.id)
        ) {
          // Keep the same array identity when nothing changed — avoids a
          // messages effect that would yank scroll back to the tip.
          if (
            visible.length === current.length &&
            visible.every(
              (message, index) => message.id === current[index]?.id,
            )
          ) {
            return current;
          }
          return visible;
        }
        const remote = visibleRemoteMessages.map((message) => ({
          ...message,
          // Only rewrite legacy system copy — never mutate free-text peers.
          text:
            message.role === "system"
              ? modernizeReservationChatMessageText(message.text, {
                  applicantNickname: nick,
                  spaceName: space.name || serverThread.spaceName,
                })
              : message.text,
        }));
        const merged = mergeChatMessagesById(visible, remote);
        if (
          merged.length === current.length &&
          merged.every((message, index) => message.id === current[index]?.id)
        ) {
          return current;
        }
        return merged;
      });
    }

    void pullServerThread();
    const timer = window.setInterval(() => {
      void pullServerThread();
    }, RESERVATION_CHAT_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      // Leaving the open thread must flush read watermark (list/header alarms).
      void fetchReservationRequestThread({
        spaceId: space.id,
        guestEmail: guestKey,
        asOwner: viewingAsOwner,
        markRead: true,
      });
    };
  }, [
    threadReady,
    requestSubmitted,
    viewingAsOwner,
    ownerGuestEmail,
    user?.email,
    space.id,
    space.name,
    displayNickname,
  ]);

  useEffect(() => {
    if (!threadReady || ownerDecision !== "approved" || sessionEndedAt) {
      return;
    }
    const endedAt = resolveReservationSessionEndedAt({
      ownerDecision,
      selectedDate,
      selectedTime,
      sessionEndedAt,
      now: new Date(nowMs),
    });
    if (!endedAt) {
      return;
    }
    setSessionEndedAt(endedAt);
    setDraft("");

    const guestKey = viewingAsOwner ? ownerGuestEmail : (user?.email ?? "");
    if (!guestKey || !selectedDate || !selectedTime) {
      return;
    }
    const thread = serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt: endedAt,
      messages,
      selectedDate,
      selectedTime,
      selectedPartySize,
      timeConfirmed,
      partyConfirmed,
      contactPhone,
      contactConfirmed,
      requestSubmitted: true,
      isReservationActive: false,
      applicantNickname: displayNickname,
      ownerDecision: "approved",
    });
    void syncApprovedReservationMessages({
      spaceId: space.id,
      guestEmail: guestKey,
      asOwner: viewingAsOwner,
      thread,
    });
  }, [
    threadReady,
    ownerDecision,
    sessionEndedAt,
    selectedDate,
    selectedTime,
    selectedPartySize,
    nowMs,
    viewingAsOwner,
    ownerGuestEmail,
    user?.email,
    space.id,
    space.name,
    messages,
    timeConfirmed,
    partyConfirmed,
    contactPhone,
    contactConfirmed,
    displayNickname,
  ]);

  useLayoutEffect(() => {
    if (!stickToBottomRef.current) {
      return;
    }
    scrollChatListToBottom();
  }, [
    messages,
    selectedDate,
    selectedTime,
    selectedPartySize,
    timeConfirmed,
    contactPhone,
    contactConfirmed,
    requestSubmitted,
    threadReady,
    ownerDecision,
  ]);

  // Live slot occupancy for calendar sold-out / strikethrough.
  useEffect(() => {
    if (!threadReady || viewingAsOwner || !user?.email) {
      return;
    }
    let cancelled = false;
    async function refreshOccupancy() {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      const result = await fetchSpaceReservationOccupancy(space.id);
      if (cancelled || !result.ok) {
        return;
      }
      setOccupancy(result.occupancy);
      setClosures(result.closures ?? {});
    }
    void refreshOccupancy();
    const timer = window.setInterval(() => {
      void refreshOccupancy();
    }, 5_000);
    function onVisible() {
      if (!document.hidden) {
        void refreshOccupancy();
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [threadReady, viewingAsOwner, user?.email, space.id]);

  function isChatListNearBottom(node: HTMLDivElement): boolean {
    return node.scrollHeight - node.scrollTop - node.clientHeight <= 80;
  }

  function scrollChatListToBottom() {
    const node = listRef.current;
    if (!node) {
      return;
    }
    ignoreChatListScrollRef.current = true;
    node.scrollTop = node.scrollHeight;
    window.requestAnimationFrame(() => {
      const latest = listRef.current;
      if (latest && stickToBottomRef.current) {
        latest.scrollTop = latest.scrollHeight;
      }
      ignoreChatListScrollRef.current = false;
    });
  }

  function pinChatListToBottom() {
    stickToBottomRef.current = true;
  }

  function handleChatListScroll() {
    if (ignoreChatListScrollRef.current) {
      return;
    }
    const node = listRef.current;
    if (!node) {
      return;
    }
    stickToBottomRef.current = isChatListNearBottom(node);
  }

  function resetPickerState() {
    setSelectedDate(null);
    setSelectedTime(null);
    setSelectedPartySize(null);
    setTimeConfirmed(false);
    setPartyConfirmed(false);
    setContactPhone("");
    setContactConfirmed(false);
  }

  function startReservation() {
    const sessionClosedForRebook =
      ownerDecision === "approved" &&
      !isReservationMessagingOpen({
        ownerDecision,
        selectedDate,
        selectedTime,
        sessionEndedAt,
        now: new Date(nowMs),
      });
    if (
      viewingAsOwner ||
      isReservationActive ||
      (requestSubmitted && !sessionClosedForRebook)
    ) {
      return;
    }

    const applicant = user?.nickname?.trim() || "회원";
    setApplicantNickname(applicant);
    setRequestSubmitError(null);
    // Post-session rebook: clear prior approved flags so a new request can start.
    if (sessionClosedForRebook) {
      setRequestSubmitted(false);
      setOwnerDecision(null);
      setSessionEndedAt(null);
    }
    setIsReservationActive(true);
    resetPickerState();
    pinChatListToBottom();
    // Clear every prior card widget before the new start row exists (covers
    // post-session rebook with no cancel-done cycle boundary).
    setMessages((current) => [
      ...archiveAllReservationCardWidgets(current).map((message) =>
        message.showDatePicker || message.showContactForm
          ? {
              ...message,
              showDatePicker: false,
              showContactForm: false,
            }
          : message,
      ),
      createReservationStartMessage(applicant, space.name),
    ]);
  }

  function cancelReservation() {
    if (viewingAsOwner || !isReservationActive || requestSubmitted) {
      return;
    }

    setIsReservationActive(false);
    resetPickerState();
    pinChatListToBottom();
    setMessages((current) => [
      ...current.map((message) =>
        message.showDatePicker ||
        message.showContactForm ||
        message.showReservationSummary
          ? {
              ...message,
              showDatePicker: false,
              showContactForm: false,
              showReservationSummary: false,
            }
          : message,
      ),
      createReservationCancelMessage(space.name),
    ]);
  }

  function handleSelectDate(dateKey: string | null) {
    if (timeConfirmed || requestSubmitted) {
      return;
    }
    setSelectedDate(dateKey);
    setSelectedTime(null);
    setSelectedPartySize(null);
  }

  function handleSelectTime(time: string) {
    if (timeConfirmed || requestSubmitted) {
      return;
    }
    setSelectedTime(time.trim() || null);
    setSelectedPartySize(null);
  }

  function handleSelectPartySize(partySize: number) {
    if (partyConfirmed || requestSubmitted) {
      return;
    }
    setSelectedPartySize(partySize);
  }

  function handleConfirmTime() {
    if (!selectedDate || !selectedTime || timeConfirmed || requestSubmitted) {
      return;
    }
    setTimeConfirmed(true);
  }

  function handleConfirmParty() {
    if (
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null ||
      partyConfirmed ||
      requestSubmitted
    ) {
      return;
    }
    setPartyConfirmed(true);
    setContactConfirmed(false);
    setContactPhone(user?.phone ? formatPhoneDisplay(user.phone) : "");
    // Keep the date-picker message (calendar + selection) visible above.
    // Stagger contact createdAt so same-tick sorts keep “아래에서 입력” above the form.
    const proceedMessage = createReservationProceedMessage(
      displayNickname,
      space.name,
      selectedDate,
      selectedTime,
      selectedPartySize,
    );
    const contactMessage = createReservationContactFormMessage();
    contactMessage.createdAt = new Date(proceedMessage.createdAt.getTime() + 1);
    pinChatListToBottom();
    setMessages((current) => [...current, proceedMessage, contactMessage]);
  }

  function handleConfirmContact() {
    if (
      !isValidPhone(contactPhone) ||
      contactConfirmed ||
      requestSubmitted ||
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null
    ) {
      return;
    }
    setContactConfirmed(true);
    const phone = formatPhoneDisplay(contactPhone);
    setContactPhone(phone);
    const summaryFields = reservationSummaryFieldsFromBooking({
      spaceName: space.name,
      dateKey: selectedDate,
      time: selectedTime,
      partySize: selectedPartySize,
      nickname: displayNickname,
      contactPhone: phone,
    });
    pinChatListToBottom();
    setMessages((current) => [
      ...current,
      createReservationSummaryMessage(summaryFields),
    ]);
  }

  function handleRequestReservation() {
    if (
      viewingAsOwner ||
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null ||
      !isValidPhone(contactPhone) ||
      requestSubmitted ||
      !user?.email ||
      submitInFlightRef.current
    ) {
      return;
    }
    const sentMessage = createReservationRequestSentMessage(
      space.name,
      displayNickname,
    );
    const dateKey = selectedDate;
    const time = selectedTime;
    const partySize = selectedPartySize;
    const phone = contactPhone;
    setRequestSubmitError(null);
    setRequestSubmitted(true);
    setIsReservationActive(false);
    setContactConfirmed(true);
    // Pending request — clear any prior approved/session state before poll resumes.
    setOwnerDecision(null);
    setSessionEndedAt(null);
    pinChatListToBottom();
    submitInFlightRef.current = true;
    pollGenerationRef.current += 1;
    const summaryFields = reservationSummaryFieldsFromBooking({
      spaceName: space.name,
      dateKey,
      time,
      partySize,
      nickname: displayNickname,
      contactPhone: phone,
    });
    setMessages((current) => {
      const stamped = summaryFields
        ? stampReservationSummaryOnMessages(current, summaryFields)
        : current;
      const nextMessages = [...stamped, sentMessage];
      const thread = serializeReservationChatThread({
        spaceId: space.id,
        spaceName: space.name,
        lastActivityAt: new Date(),
        sessionEndedAt: null,
        messages: nextMessages,
        selectedDate: dateKey,
        selectedTime: time,
        selectedPartySize: partySize,
        timeConfirmed,
        partyConfirmed,
        contactPhone: phone,
        contactConfirmed: true,
        requestSubmitted: true,
        isReservationActive: false,
        applicantNickname: displayNickname,
        ownerDecision: null,
      });
      void submitReservationRequest({
        spaceId: space.id,
        guestNickname: displayNickname,
        thread,
        markOwnerUnread: true,
      }).then((result) => {
        submitInFlightRef.current = false;
        // Drop polls that raced during submit against the previous Redis record.
        pollGenerationRef.current += 1;
        if (!result.ok) {
          setRequestSubmitted(false);
          setIsReservationActive(true);
          setMessages((local) =>
            local.filter((message) => message.id !== sentMessage.id),
          );
          setRequestSubmitError(
            result.error?.trim() || RESERVATION_REQUEST_SUBMIT_ERROR,
          );
          return;
        }
        const serverThread = reviveReservationChatThread(result.request.thread);
        if (!serverThread) {
          setRequestSubmitted(false);
          setIsReservationActive(true);
          setMessages((local) =>
            local.filter((message) => message.id !== sentMessage.id),
          );
          setRequestSubmitError(RESERVATION_REQUEST_SUBMIT_ERROR);
          return;
        }
        setRequestSubmitError(null);
        // Merge server rows (including structural summary/contact cards).
        setMessages((local) =>
          mergeChatMessagesById(local, serverThread.messages),
        );
        setRequestSubmitted(true);
        setOwnerDecision(
          result.request.ownerDecision ?? serverThread.ownerDecision ?? null,
        );
        setSessionEndedAt(null);
        setSelectedDate((prev) => serverThread.selectedDate ?? prev);
        setSelectedTime((prev) => serverThread.selectedTime ?? prev);
        setSelectedPartySize((prev) =>
          serverThread.selectedPartySize != null
            ? serverThread.selectedPartySize
            : prev,
        );
        setContactPhone((prev) =>
          serverThread.contactPhone
            ? formatPhoneDisplay(serverThread.contactPhone)
            : prev,
        );
        setContactConfirmed(true);
      });
      return nextMessages;
    });
  }

  function handleApproveReservation() {
    if (
      !viewingAsOwner ||
      !ownerGuestEmail ||
      !requestSubmitted ||
      ownerDecision ||
      decisionPending ||
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null
    ) {
      return;
    }

    const confirmedFields = reservationSummaryFieldsFromBooking({
      spaceName: space.name,
      dateKey: selectedDate,
      time: selectedTime,
      partySize: selectedPartySize,
      nickname: displayNickname,
      contactPhone,
    });
    const confirmedMessage = {
      ...createReservationConfirmedSummaryMessage(confirmedFields),
      restaurantSender: (space.viewerOwnsSpace ? "owner" : "manager") as
        | "owner"
        | "manager",
    };
    const freeChatMessage = createReservationFreeChatOpenMessage(
      displayNickname,
      space.name,
    );
    const archived = archivePastReservationCardWidgets(messages);
    const stamped = confirmedFields
      ? stampReservationSummaryOnMessages(archived, confirmedFields)
      : archived;
    const nextMessages = [...stamped, confirmedMessage, freeChatMessage];
    const endedAt = resolveReservationSessionEndedAt({
      ownerDecision: "approved",
      selectedDate,
      selectedTime,
      sessionEndedAt: null,
    });
    setOwnerDecision("approved");
    setSessionEndedAt(endedAt);
    pinChatListToBottom();
    setMessages(nextMessages);
    setDecisionPending(true);
    // Drop in-flight polls that still see pending (would re-show approve/reject).
    pollGenerationRef.current += 1;

    const thread = serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt: endedAt,
      messages: nextMessages,
      selectedDate,
      selectedTime,
      selectedPartySize,
      timeConfirmed,
      partyConfirmed,
      contactPhone,
      contactConfirmed: true,
      requestSubmitted: true,
      isReservationActive: false,
      applicantNickname: displayNickname,
      ownerDecision: "approved",
    });

    void (async () => {
      const result = await submitReservationOwnerDecision({
        spaceId: space.id,
        guestEmail: ownerGuestEmail,
        decision: "approved",
        thread,
      });
      if (!result.ok) {
        if (result.approveFailedReset && result.request) {
          // Server reset to pre-「예약하기」 + store-side system notice.
          applyServerThreadAfterCancel(result.request);
        } else if (ownerGuestEmail) {
          // Timeout / unknown failure: re-sync from Redis instead of stale rollback.
          const refreshed = await fetchReservationRequestThread({
            spaceId: space.id,
            guestEmail: ownerGuestEmail,
            asOwner: true,
          });
          if (refreshed.ok && refreshed.request) {
            applyServerThreadAfterCancel(refreshed.request);
          } else {
            setOwnerDecision(null);
            setSessionEndedAt(null);
            setMessages(messages);
          }
        } else {
          setOwnerDecision(null);
          setSessionEndedAt(null);
          setMessages(messages);
        }
      }
      setDecisionPending(false);
      pollGenerationRef.current += 1;
    })();
  }

  function buildCurrentThread(nextMessages: ChatMessage[], endedAt: Date | null) {
    return serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt: endedAt,
      messages: nextMessages,
      selectedDate,
      selectedTime,
      selectedPartySize,
      timeConfirmed,
      partyConfirmed,
      contactPhone,
      contactConfirmed,
      requestSubmitted,
      isReservationActive,
      applicantNickname: displayNickname,
      ownerDecision,
    });
  }

  function applyServerThreadAfterCancel(
    request: {
      ownerDecision?: ReservationOwnerDecision | null;
      guestNickname?: string | null;
      adminRegistered?: boolean;
      thread: unknown;
    },
  ) {
    const serverThread = reviveReservationChatThread(request.thread);
    if (!serverThread) {
      return;
    }
    const viewer = viewingAsOwner ? "owner" : "guest";
    const registered = Boolean(
      request.adminRegistered || serverThread.adminRegistered,
    );
    const visibleMessages = filterReservationChatMessagesForViewer(
      serverThread.messages,
      viewer,
      { adminRegistered: registered },
    );
    const decision =
      request.ownerDecision ?? serverThread.ownerDecision ?? null;
    setAdminRegistered(registered);
    // Always write through (including false) so the header 「관리자예약」 chip
    // clears after admin-register cancel; skipping when equal can leave a
    // stale true on activeChat after cancel-done.
    patchActiveChat({ adminRegistered: registered });
    setOwnerDecision(decision);
    setRequestSubmitted(serverThread.requestSubmitted);
    setIsReservationActive(serverThread.isReservationActive);
    setSelectedDate(serverThread.selectedDate);
    setSelectedTime(serverThread.selectedTime);
    setSelectedPartySize(serverThread.selectedPartySize);
    setTimeConfirmed(serverThread.timeConfirmed);
    setPartyConfirmed(serverThread.partyConfirmed);
    setContactPhone(
      serverThread.contactPhone
        ? formatPhoneDisplay(serverThread.contactPhone)
        : "",
    );
    setContactConfirmed(serverThread.contactConfirmed);
    setSessionEndedAt(serverThread.sessionEndedAt);
    const nick =
      serverThread.applicantNickname.trim() ||
      request.guestNickname?.trim() ||
      displayNickname;
    if (nick) {
      setApplicantNickname(nick);
    }
    setMessages(
      visibleMessages.map((message) => ({
        ...message,
        text:
          message.role === "system"
            ? modernizeReservationChatMessageText(message.text, {
                applicantNickname: nick,
                spaceName: space.name || serverThread.spaceName,
              })
            : message.text,
      })),
    );
  }

  async function runGuestCancelFlowStep(kind: GuestReservationCancelFlowKind) {
    if (cancelFlowPending) {
      return;
    }
    // Guest cancel, or store cancel on admin-registered threads only.
    if (viewingAsOwner) {
      if (!adminRegistered || !ownerGuestEmail) {
        return;
      }
    } else if (!user?.email) {
      return;
    }
    if (!selectedDate || !selectedTime) {
      return;
    }
    if (kind === "request_cancel") {
      return;
    }
    const guestEmail = viewingAsOwner ? ownerGuestEmail : user!.email;
    const cutoffBlocked =
      kind !== "day_blocked" &&
      isReservationCancelCutoffReached({
        selectedDate,
        selectedTime,
        adminRegistered: viewingAsOwner && adminRegistered,
        now: new Date(nowMs),
      });
    const effectiveKind: GuestReservationCancelFlowKind = cutoffBlocked
      ? "day_blocked"
      : kind;
    setCancelFlowPending(true);
    const optimistic = createGuestReservationCancelFlowMessage(effectiveKind, {
      nickname: displayNickname,
      spaceName: space.name,
      dateKey: selectedDate,
      time: selectedTime,
      adminRegistered: viewingAsOwner && adminRegistered,
    });
    pinChatListToBottom();
    setMessages((current) =>
      [...current, optimistic].sort(compareChatMessagesByTime),
    );
    const result = await submitGuestReservationCancelFlowStep({
      spaceId: space.id,
      guestEmail,
      kind: effectiveKind,
      asOwner: viewingAsOwner,
    });
    if (!result.ok) {
      setMessages((current) =>
        current.filter((message) => message.id !== optimistic.id),
      );
      // Club cancel sync failed: booking kept + shared chat notice on server.
      if (result.cancelSyncFailed && result.request) {
        applyServerThreadAfterCancel(result.request);
      }
      setCancelFlowPending(false);
      return;
    }
    applyServerThreadAfterCancel(result.request);
    if (
      effectiveKind === "continue" ||
      effectiveKind === "done" ||
      effectiveKind === "day_blocked"
    ) {
      setDraft("");
    }
    setCancelFlowPending(false);
  }

  /** Withdraw pending request before owner decision (shared system row). */
  async function cancelPendingReservationRequest() {
    if (
      viewingAsOwner ||
      cancelFlowPending ||
      !user?.email ||
      !requestSubmitted ||
      ownerDecision ||
      !selectedDate ||
      !selectedTime
    ) {
      return;
    }
    setCancelFlowPending(true);
    const optimistic = createGuestReservationCancelFlowMessage(
      "request_cancel",
      {
        nickname: displayNickname,
        spaceName: space.name,
        dateKey: selectedDate,
        time: selectedTime,
      },
    );
    pinChatListToBottom();
    setMessages((current) =>
      [...current, optimistic].sort(compareChatMessagesByTime),
    );
    const result = await submitGuestReservationCancelFlowStep({
      spaceId: space.id,
      guestEmail: user.email,
      kind: "request_cancel",
    });
    if (!result.ok) {
      setMessages((current) =>
        current.filter((message) => message.id !== optimistic.id),
      );
      setCancelFlowPending(false);
      return;
    }
    applyServerThreadAfterCancel(result.request);
    setDraft("");
    setCancelFlowPending(false);
  }

  async function runOwnerRejectFlowStep(
    kind: OwnerReservationRejectFlowKind,
    reason?: OwnerReservationRejectReason | null,
  ) {
    if (
      !viewingAsOwner ||
      rejectFlowPending ||
      !ownerGuestEmail ||
      !selectedDate ||
      !selectedTime
    ) {
      return;
    }
    if ((kind === "final_ask" || kind === "done") && !reason) {
      return;
    }
    setRejectFlowPending(true);
    // Hide approve/reject immediately; drop polls that still look awaiting.
    pollGenerationRef.current += 1;
    const optimistic = createOwnerReservationRejectFlowMessage(kind, {
      nickname: displayNickname,
      spaceName: space.name,
      dateKey: selectedDate,
      time: selectedTime,
      reason,
    });
    pinChatListToBottom();
    setMessages((current) =>
      [...current, optimistic].sort(compareChatMessagesByTime),
    );
    const result = await submitOwnerReservationRejectFlowStep({
      spaceId: space.id,
      guestEmail: ownerGuestEmail,
      kind,
      ...(reason ? { reason } : {}),
    });
    if (!result.ok) {
      setMessages((current) =>
        current.filter((message) => message.id !== optimistic.id),
      );
      setRejectFlowPending(false);
      return;
    }
    applyServerThreadAfterCancel(result.request);
    if (kind === "continue" || kind === "done") {
      setDraft("");
    }
    setRejectFlowPending(false);
  }

  async function runVisitReviewChoice(choice: VisitReviewChoice) {
    if (!viewingAsOwner || visitReviewPending || !ownerGuestEmail) {
      return;
    }
    setVisitReviewPending(true);
    pollGenerationRef.current += 1;
    const result = await submitOwnerVisitReviewChoice({
      spaceId: space.id,
      guestEmail: ownerGuestEmail,
      choice,
    });
    if (result.ok) {
      pinChatListToBottom();
      applyServerThreadAfterCancel(result.request);
    }
    setVisitReviewPending(false);
  }

  function handleSharedSlotChipClick() {
    if (
      (viewingAsOwner && !adminRegistered) ||
      sharedSlotChipDisabled ||
      cancelUiStep ||
      cancelFlowPending ||
      !messageInputEnabled
    ) {
      return;
    }
    void runGuestCancelFlowStep("ask");
  }

  function sendMessage() {
    const text = draft.trim();
    if (
      !text ||
      !messageInputEnabled ||
      cancelUiStep ||
      sendingRef.current
    ) {
      return;
    }
    const guestKey = viewingAsOwner ? ownerGuestEmail : (user?.email ?? "");
    if (!guestKey) {
      return;
    }

    const nextMessage = viewingAsOwner
      ? {
          ...createRestaurantMessage(text),
          restaurantSender: (space.viewerOwnsSpace ? "owner" : "manager") as
            | "owner"
            | "manager",
        }
      : createGuestMessage(text);
    sendingRef.current = true;
    // Swallow trailing IME commit into the cleared field (e.g. leftover "ㅏ").
    ignoreDraftUntilRef.current = Date.now() + 200;
    setDraft("");
    pinChatListToBottom();
    setMessages((current) =>
      [...current, nextMessage].sort(compareChatMessagesByTime),
    );
    keepInputFocused();

    // Append-only on the server — never replace the full thread on send.
    void (async () => {
      const result = await appendApprovedReservationMessage({
        spaceId: space.id,
        guestEmail: guestKey,
        asOwner: viewingAsOwner,
        message: {
          id: nextMessage.id,
          role: nextMessage.role,
          text: nextMessage.text,
          createdAt: nextMessage.createdAt.toISOString(),
        },
      });
      if (!result.ok) {
        setMessages((current) =>
          current.filter((message) => message.id !== nextMessage.id),
        );
        setDraft(text);
      }
      sendingRef.current = false;
      keepInputFocused();
    })();
  }

  const messagingWindowOpen = isReservationMessagingOpen({
    ownerDecision,
    selectedDate,
    selectedTime,
    sessionEndedAt,
    now: new Date(nowMs),
  });
  // Admin-registered chats: store-side speakers only (no guest composer).
  const messageInputEnabled =
    messagingWindowOpen && (viewingAsOwner || !adminRegistered);
  /** Approved booking whose messaging window already closed — allow rebook. */
  const sessionClosedForRebook =
    ownerDecision === "approved" && !messagingWindowOpen;
  const canStartReservation =
    !viewingAsOwner &&
    !adminRegistered &&
    !isReservationActive &&
    (!requestSubmitted || sessionClosedForRebook);
  const startOrCancelDisabled =
    viewingAsOwner || (requestSubmitted && !sessionClosedForRebook);
  /** Derived from thread so leave/re-enter keeps cancel / reject lock. */
  const cancelUiStep = activeGuestCancelUiStepFromMessages(messages);
  const cancelFlowActive = Boolean(cancelUiStep);
  const rejectUiStep = activeOwnerRejectUiStepFromMessages(messages);
  const rejectFlowActive = Boolean(rejectUiStep);
  /** Owner approve/reject only for a newly submitted request awaiting decision. */
  const showOwnerRequestPresets =
    viewingAsOwner &&
    requestSubmitted &&
    !ownerDecision &&
    !rejectFlowActive &&
    !decisionPending &&
    !rejectFlowPending;
  /** Confirmed card stays inverted only while the approval is still live. */
  const emphasizeConfirmedSummary = ownerDecision === "approved";
  /** Guest-only start/stop CTA — hide once a request is submitted / messaging open. */
  const showGuestReservationStartFooter =
    !viewingAsOwner &&
    !messageInputEnabled &&
    !showOwnerRequestPresets &&
    (!requestSubmitted || sessionClosedForRebook);
  /** Guest submitted, awaiting owner decision — disabled composer chrome. */
  const showGuestWaitingComposer =
    !viewingAsOwner &&
    requestSubmitted &&
    !ownerDecision &&
    !messageInputEnabled;
  /** Owner reject wizard in progress — disabled composer chrome. */
  const showOwnerRejectComposer =
    viewingAsOwner && rejectFlowActive && !messageInputEnabled;
  /** Owner idle / session-ended: disabled composer until a new request arrives. */
  const showOwnerWaitingComposer =
    viewingAsOwner &&
    !adminRegistered &&
    !messageInputEnabled &&
    !showOwnerRequestPresets &&
    !showOwnerRejectComposer;
  const showBottomChrome =
    showOwnerRequestPresets ||
    showGuestReservationStartFooter ||
    showGuestWaitingComposer ||
    showOwnerRejectComposer ||
    messageInputEnabled ||
    showOwnerWaitingComposer;
  const sharedSlotChipLabel = formatSharedReservationSlotChipLabel(
    selectedDate,
    selectedTime,
  );

  const sharedSlotChipDisabled = isReservationCancelCutoffReached({
    selectedDate,
    selectedTime,
    adminRegistered: viewingAsOwner && adminRegistered,
    now: new Date(nowMs),
  });
  /** Store can cancel admin-registered bookings via the same chip X + wizard. */
  const storeCanCancelAdminReservation = viewingAsOwner && adminRegistered;
  const slotChipCancelEnabled =
    (!viewingAsOwner || storeCanCancelAdminReservation) &&
    !sharedSlotChipDisabled;
  const composerInputLocked = cancelFlowActive;
  const activeCancelPromptMessageId =
    (!viewingAsOwner || adminRegistered) && cancelUiStep
      ? [...messages]
          .reverse()
          .find((message) => {
            const step = guestCancelPromptStepFromMessageId(message.id);
            return step === cancelUiStep;
          })?.id ?? null
      : null;
  const activeRejectPromptMessageId =
    viewingAsOwner && rejectUiStep
      ? [...messages]
          .reverse()
          .find((message) => {
            const step = ownerRejectPromptStepFromMessageId(message.id);
            return step === rejectUiStep;
          })?.id ?? null
      : null;
  const activeRejectReason =
    activeRejectPromptMessageId
      ? ownerRejectReasonFromMessageId(activeRejectPromptMessageId)
      : null;

  // Mid-cancel past day-of cutoff → notice + abort back to maintained booking.
  useEffect(() => {
    if (
      (viewingAsOwner && !adminRegistered) ||
      !cancelUiStep ||
      cancelFlowPending ||
      !sharedSlotChipDisabled
    ) {
      return;
    }
    void runGuestCancelFlowStep("day_blocked");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional cutoff gate
  }, [
    viewingAsOwner,
    adminRegistered,
    cancelUiStep,
    cancelFlowPending,
    sharedSlotChipDisabled,
  ]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-rsvd-bg">
      <div
        ref={listRef}
        onScroll={handleChatListScroll}
        className={`min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-4 ${
          showBottomChrome
            ? "pb-4"
            : "pb-[max(1rem,env(safe-area-inset-bottom))]"
        }`}
        aria-label={`${space.name} 예약챗`}
      >
        <div className="flex flex-col gap-3">
        {!threadReady ? null : messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-rsvd-text-muted">
            이전 대화가 없습니다.
          </p>
        ) : (
          messages.map((message) => (
            <ChatBubble
              key={message.id}
              message={message}
              spaceName={space.name}
              booking={space.booking}
              occupancy={occupancy}
              closures={closures}
              nickname={displayNickname}
              guestEmail={guestEmail}
              guestAvatarUrl={guestAvatarUrl}
              restaurantEmail={restaurantEmail}
              restaurantAvatarUrl={restaurantAvatarUrl}
              selectedDate={selectedDate}
              selectedTime={selectedTime}
              selectedPartySize={selectedPartySize}
              onSelectDate={handleSelectDate}
              onSelectTime={handleSelectTime}
              onSelectPartySize={handleSelectPartySize}
              onConfirmTime={handleConfirmTime}
              onConfirmParty={handleConfirmParty}
              timeConfirmed={timeConfirmed}
              partyConfirmed={partyConfirmed}
              contactPhone={contactPhone}
              onContactPhoneChange={setContactPhone}
              onConfirmContact={handleConfirmContact}
              contactConfirmed={contactConfirmed}
              onRequestReservation={handleRequestReservation}
              requestSubmitted={requestSubmitted}
              ownerDecision={ownerDecision}
              emphasizeConfirmedSummary={emphasizeConfirmedSummary}
              viewingAsOwner={viewingAsOwner}
              viewerOperatorRole={space.viewerOwnsSpace ? "owner" : "manager"}
              threadMessages={messages}
              cancelPromptStep={
                activeCancelPromptMessageId === message.id
                  ? cancelUiStep
                  : null
              }
              cancelFlowPending={cancelFlowPending}
              onCancelKeep={() => {
                void runGuestCancelFlowStep("continue");
              }}
              onCancelProceed={() => {
                void runGuestCancelFlowStep("final_ask");
              }}
              onCancelConfirm={() => {
                void runGuestCancelFlowStep("done");
              }}
              rejectPromptStep={
                activeRejectPromptMessageId === message.id
                  ? rejectUiStep
                  : null
              }
              rejectFlowPending={rejectFlowPending}
              onRejectKeep={() => {
                void runOwnerRejectFlowStep("continue");
              }}
              onRejectProceed={() => {
                void runOwnerRejectFlowStep("reason_ask");
              }}
              onRejectReason={(reason) => {
                void runOwnerRejectFlowStep("final_ask", reason);
              }}
              onRejectConfirm={() => {
                void runOwnerRejectFlowStep("done", activeRejectReason);
              }}
              visitReviewPending={visitReviewPending}
              onVisitReviewChoice={(choice) => {
                void runVisitReviewChoice(choice);
              }}
            />
          ))
        )}
        </div>
      </div>

      {requestSubmitError && !viewingAsOwner ? (
        <div
          className="shrink-0 border-t border-rsvd-border bg-rsvd-surface px-4 py-2 text-sm text-rsvd-danger"
          role="alert"
        >
          {requestSubmitError}
        </div>
      ) : null}
      {showBottomChrome ? (
      <div className="shrink-0 border-t border-rsvd-border bg-rsvd-surface px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {showOwnerRequestPresets ? (
          <div className="mb-0 flex min-h-11 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={decisionPending || rejectFlowPending}
              onClick={() => {
                void runOwnerRejectFlowStep("ask");
              }}
              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-danger transition hover:bg-rsvd-bg disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {RESERVATION_OWNER_REJECT_BUTTON_LABEL}
            </button>
            <button
              type="button"
              disabled={decisionPending || rejectFlowPending}
              onClick={handleApproveReservation}
              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-brand px-3.5 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {RESERVATION_OWNER_APPROVE_BUTTON_LABEL}
            </button>
          </div>
        ) : null}
        {showGuestReservationStartFooter ? (
          <div className="flex min-h-11 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={startOrCancelDisabled}
              onClick={
                isReservationActive ? cancelReservation : startReservation
              }
              className={`inline-flex h-9 items-center justify-center rounded-full border px-3.5 text-sm font-medium transition disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text ${
                isReservationActive
                  ? "border-rsvd-danger bg-rsvd-surface text-rsvd-danger hover:bg-rsvd-bg"
                  : canStartReservation
                    ? "border-rsvd-brand bg-rsvd-surface text-rsvd-brand hover:bg-rsvd-tint"
                    : "border-rsvd-border bg-rsvd-disabled-bg text-rsvd-disabled-text"
              }`}
            >
              {isReservationActive ? "예약중단" : "예약하기"}
            </button>
          </div>
        ) : null}
        {showGuestWaitingComposer ? (
          <div className="flex min-h-11 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cancelFlowPending}
              onClick={() => {
                void cancelPendingReservationRequest();
              }}
              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-danger transition hover:bg-rsvd-bg disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {RESERVATION_GUEST_PENDING_CANCEL_BUTTON_LABEL}
            </button>
          </div>
        ) : null}
        {showOwnerRejectComposer ? (
          <div>
            <label
              className="sr-only"
              htmlFor="reservation-chat-input-owner-reject"
            >
              예약 메시지 입력
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="reservation-chat-input-owner-reject"
                rows={1}
                value=""
                readOnly
                aria-disabled
                placeholder={RESERVATION_OWNER_REJECT_INPUT_PLACEHOLDER}
                className="reservation-chat-input max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm leading-snug text-rsvd-text-muted placeholder:text-rsvd-text-muted"
              />
              <button
                type="button"
                aria-label="보내기"
                aria-disabled
                disabled
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rsvd-disabled-bg text-rsvd-disabled-text"
              >
                <SendArrowIcon />
              </button>
            </div>
          </div>
        ) : null}
        {showOwnerWaitingComposer ? (
          <div>
            <label className="sr-only" htmlFor="reservation-chat-input-waiting">
              예약 메시지 입력
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="reservation-chat-input-waiting"
                rows={1}
                value=""
                readOnly
                aria-disabled
                placeholder={RESERVATION_OWNER_WAITING_INPUT_PLACEHOLDER}
                className="reservation-chat-input max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-rsvd-border bg-rsvd-bg px-3.5 py-2.5 text-sm leading-snug text-rsvd-text-muted placeholder:text-rsvd-text-muted"
              />
              <button
                type="button"
                aria-label="보내기"
                aria-disabled
                disabled
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rsvd-disabled-bg text-rsvd-disabled-text"
              >
                <SendArrowIcon />
              </button>
            </div>
          </div>
        ) : null}
        {messageInputEnabled ? (
          <div>
            {sharedSlotChipLabel ? (
              <div className="mb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!slotChipCancelEnabled || cancelFlowPending}
                  aria-disabled={!slotChipCancelEnabled || cancelFlowPending}
                  aria-label={`공유 예약 ${sharedSlotChipLabel}`}
                  onClick={handleSharedSlotChipClick}
                  className={`inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text ${
                    viewingAsOwner && !adminRegistered
                      ? "pointer-events-none"
                      : ""
                  } ${
                    cancelFlowActive
                      ? "border-rsvd-danger bg-rsvd-surface text-rsvd-danger"
                      : "border-rsvd-border bg-rsvd-surface text-rsvd-brand"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 shrink-0 bg-current"
                    style={{
                      maskImage: `url(${brandLogos.symbolCalendarMask})`,
                      WebkitMaskImage: `url(${brandLogos.symbolCalendarMask})`,
                      maskSize: "contain",
                      WebkitMaskSize: "contain",
                      maskRepeat: "no-repeat",
                      WebkitMaskRepeat: "no-repeat",
                      maskPosition: "center",
                      WebkitMaskPosition: "center",
                    }}
                  />
                  <span className="truncate">{sharedSlotChipLabel}</span>
                  {slotChipCancelEnabled ? (
                    <IconClose className="h-3 w-3 shrink-0 opacity-80" />
                  ) : null}
                </button>
                {freeChatCountdownLabel ? (
                  <span className="shrink-0 text-xs tabular-nums text-rsvd-text-muted">
                    {freeChatCountdownLabel}
                  </span>
                ) : null}
              </div>
            ) : null}
            <label className="sr-only" htmlFor="reservation-chat-input">
              예약 메시지 입력
            </label>
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                id="reservation-chat-input"
                rows={1}
                value={composerInputLocked ? "" : draft}
                enterKeyHint="send"
                autoComplete="off"
                readOnly={composerInputLocked}
                aria-disabled={composerInputLocked}
                onChange={(event) => {
                  if (composerInputLocked) {
                    return;
                  }
                  if (Date.now() < ignoreDraftUntilRef.current) {
                    setDraft("");
                    return;
                  }
                  setDraft(event.target.value);
                }}
                onBlur={() => {
                  if (composerInputLocked) {
                    return;
                  }
                  if (
                    sendingRef.current ||
                    Date.now() < retainFocusUntilRef.current
                  ) {
                    keepInputFocused();
                  }
                }}
                onCompositionStart={() => {
                  imeComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  imeComposingRef.current = false;
                }}
                onKeyDown={(event) => {
                  if (composerInputLocked) {
                    event.preventDefault();
                    return;
                  }
                  if (event.key !== "Enter" || event.shiftKey) {
                    return;
                  }
                  if (
                    event.nativeEvent.isComposing ||
                    event.keyCode === 229 ||
                    imeComposingRef.current
                  ) {
                    return;
                  }
                  event.preventDefault();
                  sendMessage();
                }}
                placeholder={
                  composerInputLocked
                    ? RESERVATION_CANCEL_INPUT_PLACEHOLDER
                    : "메시지를 입력하세요"
                }
                className="reservation-chat-input max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm leading-snug text-rsvd-text placeholder:text-rsvd-text-muted read-only:bg-rsvd-bg read-only:text-rsvd-text-muted"
              />
              <button
                type="button"
                aria-label="보내기"
                aria-disabled={composerInputLocked || !draft.trim()}
                onPointerDown={(event) => {
                  event.preventDefault();
                  if (composerInputLocked) {
                    return;
                  }
                  retainFocusUntilRef.current = Date.now() + 800;
                  keepInputFocused();
                }}
                onClick={() => {
                  if (composerInputLocked || !draft.trim()) {
                    return;
                  }
                  sendMessage();
                }}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${
                  !composerInputLocked && draft.trim()
                    ? "bg-rsvd-brand text-rsvd-on-brand hover:bg-rsvd-brand-strong"
                    : "bg-rsvd-disabled-bg text-rsvd-disabled-text"
                }`}
              >
                <SendArrowIcon />
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}

function ChatBubble({
  message,
  spaceName,
  booking,
  occupancy = {},
  closures = {},
  nickname,
  guestEmail,
  guestAvatarUrl,
  restaurantEmail,
  restaurantAvatarUrl,
  selectedDate,
  selectedTime,
  selectedPartySize,
  onSelectDate,
  onSelectTime,
  onSelectPartySize,
  onConfirmTime,
  onConfirmParty,
  timeConfirmed,
  partyConfirmed,
  contactPhone,
  onContactPhoneChange,
  onConfirmContact,
  contactConfirmed,
  onRequestReservation,
  requestSubmitted,
  ownerDecision,
  emphasizeConfirmedSummary,
  viewingAsOwner,
  viewerOperatorRole,
  threadMessages,
  cancelPromptStep = null,
  cancelFlowPending = false,
  onCancelKeep,
  onCancelProceed,
  onCancelConfirm,
  rejectPromptStep = null,
  rejectFlowPending = false,
  onRejectKeep,
  onRejectProceed,
  onRejectReason,
  onRejectConfirm,
  visitReviewPending = false,
  onVisitReviewChoice,
}: {
  message: ChatMessage;
  spaceName: string;
  booking: SpaceItem["booking"];
  occupancy?: ReservationOccupancyMap;
  closures?: ReservationSlotClosureMap;
  nickname: string;
  guestEmail: string;
  guestAvatarUrl: string;
  restaurantEmail: string;
  restaurantAvatarUrl: string;
  selectedDate: string | null;
  selectedTime: string | null;
  selectedPartySize: number | null;
  onSelectDate: (dateKey: string | null) => void;
  onSelectTime: (time: string) => void;
  onSelectPartySize: (partySize: number) => void;
  onConfirmTime: () => void;
  onConfirmParty: () => void;
  timeConfirmed: boolean;
  partyConfirmed: boolean;
  contactPhone: string;
  onContactPhoneChange: (value: string) => void;
  onConfirmContact: () => void;
  contactConfirmed: boolean;
  onRequestReservation: () => void;
  requestSubmitted: boolean;
  ownerDecision: ReservationOwnerDecision | null;
  emphasizeConfirmedSummary: boolean;
  viewingAsOwner: boolean;
  /** Store-side viewer's own speaker role (owner vs 책임자), for bubble alignment. */
  viewerOperatorRole?: RestaurantSenderRole;
  threadMessages: ChatMessage[];
  cancelPromptStep?: "confirm" | "final" | null;
  cancelFlowPending?: boolean;
  onCancelKeep?: () => void;
  onCancelProceed?: () => void;
  onCancelConfirm?: () => void;
  rejectPromptStep?: "confirm" | "reason" | "final" | null;
  rejectFlowPending?: boolean;
  onRejectKeep?: () => void;
  onRejectProceed?: () => void;
  onRejectReason?: (reason: OwnerReservationRejectReason) => void;
  onRejectConfirm?: () => void;
  visitReviewPending?: boolean;
  onVisitReviewChoice?: (choice: VisitReviewChoice) => void;
}) {
  const visitReviewSlotKey = viewingAsOwner
    ? slotKeyFromVisitReviewPromptId(message.id)
    : null;
  const visitReviewSelected = visitReviewSlotKey
    ? findVisitReviewChoice(threadMessages, visitReviewSlotKey)
    : null;
  const isSelf = isReservationChatSelfMessage(
    message.role,
    viewingAsOwner,
    message.restaurantSender,
    viewerOperatorRole,
  );
  const speakerLabel = speakerLabelFor(
    message.role,
    spaceName,
    nickname,
    message.restaurantSender,
  );
  const speakerAvatar = speakerAvatarPropsFor(message.role, {
    guestEmail,
    guestAvatarUrl,
    restaurantEmail,
    restaurantAvatarUrl,
  });
  const timeLabel = formatMessageTime(message.createdAt);
  const hasText = Boolean(message.text.trim());
  const showInteractiveShell =
    hasText ||
    message.showContactForm ||
    message.showReservationSummary ||
    message.showReservationConfirmedSummary;
  const liveSummaryFields = reservationSummaryFieldsFromBooking({
    spaceName,
    dateKey: selectedDate,
    time: selectedTime,
    partySize: selectedPartySize,
    nickname,
    contactPhone: formatPhoneDisplay(contactPhone),
  });
  const summaryFields =
    message.showReservationSummary || message.showReservationConfirmedSummary
      ? (message.reservationSummary ?? liveSummaryFields)
      : null;

  return (
    <div className={`flex flex-col ${isSelf ? "items-end" : "items-start"}`}>
      {speakerLabel && showInteractiveShell ? (
        <div className="mb-1 flex items-center gap-1.5 px-1">
          <ChatSpeakerAvatar
            imageUrl={speakerAvatar.imageUrl}
            email={speakerAvatar.email}
            fallbackSrc={speakerAvatar.fallbackSrc}
            className="h-5 w-5"
          />
          <p className="text-xs font-medium text-rsvd-text-muted">
            {speakerLabel}
          </p>
        </div>
      ) : null}
      {hasText ? (
        <div
          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed text-[var(--rsvd-chat-text)] ${
            isSelf
              ? "rounded-br-md bg-[var(--rsvd-chat-self-bg)]"
              : "rounded-bl-md border border-rsvd-border bg-[var(--rsvd-chat-restaurant-bg)]"
          }`}
        >
          {message.text}
        </div>
      ) : null}
      {cancelPromptStep ? (
        <div className="mt-2 flex max-w-[82%] flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={cancelFlowPending}
            onClick={onCancelKeep}
            className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          >
            {RESERVATION_CANCEL_KEEP_BUTTON_LABEL}
          </button>
          {cancelPromptStep === "confirm" ? (
            <button
              type="button"
              disabled={cancelFlowPending}
              onClick={onCancelProceed}
              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-danger transition hover:bg-rsvd-bg disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {RESERVATION_CANCEL_PROCEED_BUTTON_LABEL}
            </button>
          ) : (
            <button
              type="button"
              disabled={cancelFlowPending}
              onClick={onCancelConfirm}
              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-danger px-3.5 text-sm font-medium text-rsvd-on-brand transition hover:opacity-90 disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {RESERVATION_CANCEL_CONFIRM_BUTTON_LABEL}
            </button>
          )}
        </div>
      ) : null}
      {rejectPromptStep ? (
        <div className="mt-2 flex max-w-[82%] flex-wrap items-center gap-2">
          {rejectPromptStep === "reason" ? (
            OWNER_RESERVATION_REJECT_REASONS.map((reason) => (
              <button
                key={reason.id}
                type="button"
                disabled={rejectFlowPending}
                onClick={() => onRejectReason?.(reason.id)}
                className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {reason.label}
              </button>
            ))
          ) : (
            <>
              <button
                type="button"
                disabled={rejectFlowPending}
                onClick={onRejectKeep}
                className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {RESERVATION_CANCEL_KEEP_BUTTON_LABEL}
              </button>
              {rejectPromptStep === "confirm" ? (
                <button
                  type="button"
                  disabled={rejectFlowPending}
                  onClick={onRejectProceed}
                  className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-danger transition hover:bg-rsvd-bg disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                >
                  {RESERVATION_OWNER_REJECT_PROCEED_BUTTON_LABEL}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={rejectFlowPending}
                  onClick={onRejectConfirm}
                  className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-danger px-3.5 text-sm font-medium text-rsvd-on-brand transition hover:opacity-90 disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                >
                  {RESERVATION_CANCEL_CONFIRM_BUTTON_LABEL}
                </button>
              )}
            </>
          )}
        </div>
      ) : null}
      {visitReviewSlotKey ? (
        <div
          className="mt-2 flex max-w-[82%] flex-wrap items-center gap-2"
          role="group"
          aria-label="방문 평가"
        >
          {VISIT_REVIEW_CHOICES.map((choice) => {
            const selected = visitReviewSelected === choice.id;
            const locked = visitReviewSelected != null;
            return (
              <button
                key={choice.id}
                type="button"
                aria-pressed={selected}
                disabled={locked || visitReviewPending}
                onClick={() => onVisitReviewChoice?.(choice.id)}
                className={`inline-flex h-9 items-center justify-center rounded-full border px-3.5 text-sm font-medium transition ${
                  selected
                    ? "border-rsvd-brand bg-rsvd-brand text-rsvd-on-brand"
                    : locked
                      ? "border-rsvd-border bg-rsvd-disabled-bg text-rsvd-disabled-text"
                      : choice.id === "no_show"
                        ? "border-rsvd-border bg-rsvd-surface text-rsvd-text-muted hover:bg-rsvd-bg disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                        : "border-rsvd-brand bg-rsvd-surface text-rsvd-brand hover:bg-rsvd-tint disabled:border-rsvd-border disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {selected ? "✓ " : ""}
                {choice.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {hasText ? (
        <p className="mt-1 px-1 text-[0.7rem] text-rsvd-text-muted">{timeLabel}</p>
      ) : null}
      {message.showDatePicker ? (
        <div className="mt-2 w-full max-w-[20rem]">
          <ReservationDateCalendar
            spaceName={spaceName}
            booking={booking}
            occupancy={occupancy}
            closures={closures}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            selectedPartySize={selectedPartySize}
            onSelectDate={onSelectDate}
            onSelectTime={onSelectTime}
            onSelectPartySize={onSelectPartySize}
            onConfirmTime={onConfirmTime}
            onConfirmParty={onConfirmParty}
            timeConfirmed={timeConfirmed}
            partyConfirmed={partyConfirmed}
          />
        </div>
      ) : null}
      {message.showContactForm ? (
        <div className="mt-1 w-full">
          <ReservationContactForm
            value={contactPhone}
            onChange={onContactPhoneChange}
            onConfirm={onConfirmContact}
            confirmed={contactConfirmed || requestSubmitted}
            canConfirm={isValidPhone(contactPhone)}
          />
        </div>
      ) : null}
      {summaryFields ? (
        <div className="mt-1 w-full">
          <ReservationSummaryCard
            fields={summaryFields}
            onRequest={onRequestReservation}
            requested={
              message.showReservationConfirmedSummary
                ? true
                : isReservationSummaryRequestLocked({
                    messageId: message.id,
                    messages: threadMessages,
                    requestSubmitted,
                    ownerDecision,
                  })
            }
            emphasized={
              message.showReservationConfirmedSummary
                ? emphasizeConfirmedSummary &&
                  !hasGuestCancelDoneAfterMessage(
                    message.id,
                    threadMessages,
                  )
                : shouldEmphasizeReservationRequestSummary({
                    messageId: message.id,
                    messages: threadMessages,
                    ownerDecision,
                  })
            }
            cancelled={hasGuestCancelDoneAfterMessage(
              message.id,
              threadMessages,
            )}
            variant={
              message.showReservationConfirmedSummary ? "confirmed" : "request"
            }
          />
        </div>
      ) : null}
    </div>
  );
}

function speakerAvatarPropsFor(
  role: ChatRole,
  input: {
    guestEmail: string;
    guestAvatarUrl: string;
    restaurantEmail: string;
    restaurantAvatarUrl: string;
  },
): {
  imageUrl?: string | null;
  email?: string | null;
  fallbackSrc?: string | null;
} {
  if (role === "system") {
    return {
      imageUrl: brandLogos.symbolProfile,
    };
  }
  if (role === "restaurant") {
    return {
      imageUrl: input.restaurantAvatarUrl,
      email: input.restaurantEmail,
      fallbackSrc: brandLogos.symbolStore,
    };
  }
  return {
    imageUrl: input.guestAvatarUrl,
    email: input.guestEmail,
  };
}

function formatMessageTime(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function SendArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 -translate-x-[2px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6v6a4 4 0 0 1-4 4H6" />
      <path d="M10 12l-4 4 4 4" />
    </svg>
  );
}
