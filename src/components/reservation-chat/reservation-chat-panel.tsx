"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChatSpeakerAvatar } from "@/components/reservation-chat/chat-speaker-avatar";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationContactForm } from "@/components/reservation-chat/reservation-contact-form";
import { ReservationDateCalendar } from "@/components/reservation-chat/reservation-date-calendar";
import { ReservationSummaryCard } from "@/components/reservation-chat/reservation-summary-card";
import {
  readReservationChatThread,
  writeReservationChatThread,
} from "@/data/reservation-chat-client";
import { fetchProfileAvatarUrls } from "@/data/profile-avatar-client";
import {
  fetchReservationRequestThread,
  submitReservationRequest,
} from "@/data/reservation-request-client";
import {
  formatPhoneDisplay,
  isValidPhone,
  normalizeEmail,
} from "@/domain/auth";
import {
  createGuestMessage,
  createReservationCancelMessage,
  createReservationContactFormMessage,
  createReservationProceedMessage,
  createReservationRequestSentMessage,
  createReservationStartMessage,
  createReservationSummaryMessage,
  modernizeReservationChatMessageText,
  RESERVATION_OWNER_APPROVE_BUTTON_LABEL,
  RESERVATION_OWNER_REJECT_BUTTON_LABEL,
  SYSTEM_SPEAKER_EMAIL,
  isReservationChatSelfMessage,
  speakerLabelFor,
  type ChatMessage,
  type ChatRole,
} from "@/domain/reservation-chat";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import type { SpaceItem } from "@/domain/space";
import { brandLogos } from "@/lib/brand-assets";

type ReservationChatPanelProps = {
  space: SpaceItem;
};

export function ReservationChatPanel({ space }: ReservationChatPanelProps) {
  const { user } = useAuth();
  const { activeChat, patchActiveChat } = useReservationChat();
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
  const [isReservationActive, setIsReservationActive] = useState(false);
  const [threadReady, setThreadReady] = useState(false);
  const [applicantNickname, setApplicantNickname] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const displayNickname = viewingAsOwner
    ? applicantNickname || "손님"
    : applicantNickname || user?.nickname || "";
  const guestEmail = viewingAsOwner
    ? ownerGuestEmail
    : (user?.email ?? "");
  const restaurantEmail = space.storeAdminEmail?.trim() || "";
  const [guestAvatarUrl, setGuestAvatarUrl] = useState("");
  const [restaurantAvatarUrl, setRestaurantAvatarUrl] = useState("");
  const [systemAvatarUrl, setSystemAvatarUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    const emails = [guestEmail, restaurantEmail, SYSTEM_SPEAKER_EMAIL];
    void (async () => {
      const urls = await fetchProfileAvatarUrls(emails);
      if (cancelled) {
        return;
      }
      setGuestAvatarUrl(urls[normalizeEmail(guestEmail)] || "");
      setRestaurantAvatarUrl(urls[normalizeEmail(restaurantEmail)] || "");
      setSystemAvatarUrl(urls[normalizeEmail(SYSTEM_SPEAKER_EMAIL)] || "");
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
          if (stored) {
            applyThreadState({
              ...stored,
              applicantNickname:
                fromRequest || stored.applicantNickname || "",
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
      const stored = readReservationChatThread(user.email, space.id);
      if (cancelled) {
        return;
      }
      if (stored) {
        const nick = stored.applicantNickname.trim() || guestNick;
        applyThreadState({
          ...stored,
          applicantNickname: nick,
          messages: stored.messages.map((message) => ({
            ...message,
            text: modernizeReservationChatMessageText(message.text, {
              applicantNickname: nick,
              spaceName: stored.spaceName || space.name,
            }),
          })),
        });
        if (stored.requestSubmitted) {
          // Mark guest-side read watermark on the shared server thread.
          void fetchReservationRequestThread({
            spaceId: space.id,
            guestEmail: user.email,
          });
        }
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
    }) {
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
      // Session-end detection deferred — retention uses the 60-day floor.
      sessionEndedAt: null,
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
    });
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
  ]);

  useEffect(() => {
    const node = listRef.current;
    if (!node) {
      return;
    }
    node.scrollTop = node.scrollHeight;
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
  ]);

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
    if (viewingAsOwner || isReservationActive || requestSubmitted) {
      return;
    }

    const applicant = user?.nickname?.trim() || "회원";
    setApplicantNickname(applicant);
    setIsReservationActive(true);
    resetPickerState();
    setMessages((current) => [
      ...current,
      createReservationStartMessage(applicant, space.name),
    ]);
  }

  function cancelReservation() {
    if (viewingAsOwner || !isReservationActive || requestSubmitted) {
      return;
    }

    setIsReservationActive(false);
    resetPickerState();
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
    setSelectedTime(time);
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
    setMessages((current) => [
      ...current,
      createReservationProceedMessage(
        displayNickname,
        space.name,
        selectedDate,
        selectedTime,
        selectedPartySize,
      ),
      createReservationContactFormMessage(),
    ]);
  }

  function handleConfirmContact() {
    if (!isValidPhone(contactPhone) || contactConfirmed || requestSubmitted) {
      return;
    }
    setContactConfirmed(true);
    setContactPhone(formatPhoneDisplay(contactPhone));
    setMessages((current) => [...current, createReservationSummaryMessage()]);
  }

  function handleRequestReservation() {
    if (
      viewingAsOwner ||
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null ||
      !isValidPhone(contactPhone) ||
      requestSubmitted ||
      !user?.email
    ) {
      return;
    }
    const sentMessage = createReservationRequestSentMessage(
      space.name,
      displayNickname,
    );
    const nextMessages = [...messages, sentMessage];
    setRequestSubmitted(true);
    setIsReservationActive(false);
    setMessages(nextMessages);

    const thread = serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name,
      lastActivityAt: new Date(),
      sessionEndedAt: null,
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
    });
    void submitReservationRequest({
      spaceId: space.id,
      guestNickname: displayNickname,
      thread,
      markOwnerUnread: true,
    });
  }

  function sendMessage() {
    const text = draft.trim();
    if (!text) {
      return;
    }

    setMessages((current) => [...current, createGuestMessage(text)]);
    setDraft("");
  }

  const canStartReservation =
    !viewingAsOwner && !isReservationActive && !requestSubmitted;
  const startOrCancelDisabled = viewingAsOwner || requestSubmitted;
  /** Owner responds while a submitted request is still pending. */
  const showOwnerRequestPresets = viewingAsOwner && requestSubmitted;
  // Free-text input stays off for the current reservation flow; enable later.
  const messageInputEnabled = false;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-rsvd-bg">
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4"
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
              nickname={displayNickname}
              guestEmail={guestEmail}
              guestAvatarUrl={guestAvatarUrl}
              restaurantEmail={restaurantEmail}
              restaurantAvatarUrl={restaurantAvatarUrl}
              systemAvatarUrl={systemAvatarUrl}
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
              emphasizePendingSummary={requestSubmitted}
              viewingAsOwner={viewingAsOwner}
            />
          ))
        )}
        </div>
      </div>

      <div className="shrink-0 border-t border-rsvd-border bg-rsvd-surface px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div
          className={`flex min-h-11 flex-wrap items-center gap-2 ${
            messageInputEnabled ? "mb-3" : ""
          }`}
        >
          {showOwnerRequestPresets ? (
            <>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3.5 text-sm font-medium text-rsvd-danger transition hover:bg-rsvd-bg"
              >
                {RESERVATION_OWNER_REJECT_BUTTON_LABEL}
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-brand px-3.5 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
              >
                {RESERVATION_OWNER_APPROVE_BUTTON_LABEL}
              </button>
            </>
          ) : (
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
          )}
        </div>
        {messageInputEnabled ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage();
            }}
          >
            <label className="sr-only" htmlFor="reservation-chat-input">
              예약 메시지 입력
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="reservation-chat-input"
                rows={1}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="메시지를 입력하세요"
                className="reservation-chat-input max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm leading-snug text-rsvd-text placeholder:text-rsvd-text-muted"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="보내기"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rsvd-brand text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                <SendArrowIcon />
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}

function ChatBubble({
  message,
  spaceName,
  booking,
  nickname,
  guestEmail,
  guestAvatarUrl,
  restaurantEmail,
  restaurantAvatarUrl,
  systemAvatarUrl,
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
  emphasizePendingSummary,
  viewingAsOwner,
}: {
  message: ChatMessage;
  spaceName: string;
  booking: SpaceItem["booking"];
  nickname: string;
  guestEmail: string;
  guestAvatarUrl: string;
  restaurantEmail: string;
  restaurantAvatarUrl: string;
  systemAvatarUrl: string;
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
  emphasizePendingSummary: boolean;
  viewingAsOwner: boolean;
}) {
  const isSelf = isReservationChatSelfMessage(message.role, viewingAsOwner);
  const speakerLabel = speakerLabelFor(message.role, spaceName, nickname);
  const speakerAvatar = speakerAvatarPropsFor(message.role, {
    guestEmail,
    guestAvatarUrl,
    restaurantEmail,
    restaurantAvatarUrl,
    systemAvatarUrl,
  });
  const timeLabel = formatMessageTime(message.createdAt);
  const hasText = Boolean(message.text.trim());
  const showInteractiveShell =
    hasText ||
    message.showContactForm ||
    message.showReservationSummary;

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
      {hasText ? (
        <p className="mt-1 px-1 text-[0.7rem] text-rsvd-text-muted">{timeLabel}</p>
      ) : null}
      {message.showDatePicker ? (
        <div className="mt-2 w-full max-w-[20rem]">
          <ReservationDateCalendar
            spaceName={spaceName}
            booking={booking}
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
      {message.showReservationSummary &&
      selectedDate &&
      selectedTime &&
      selectedPartySize != null ? (
        <div className="mt-1 w-full">
          <ReservationSummaryCard
            fields={{
              spaceName,
              dateKey: selectedDate,
              time: selectedTime,
              partySize: selectedPartySize,
              nickname,
              contactPhone: formatPhoneDisplay(contactPhone),
            }}
            onRequest={onRequestReservation}
            requested={requestSubmitted}
            emphasized={emphasizePendingSummary}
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
    systemAvatarUrl: string;
  },
): {
  imageUrl?: string | null;
  email?: string | null;
  fallbackSrc?: string | null;
} {
  if (role === "system") {
    return {
      imageUrl: input.systemAvatarUrl,
      email: SYSTEM_SPEAKER_EMAIL,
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
