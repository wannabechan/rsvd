"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconClose } from "@/components/admin/admin-icons";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import {
  ADMIN_RESERVATION_CHIP_LABEL,
  ADMIN_RESERVATION_CONFIRM_PROMPT,
  ADMIN_RESERVATION_CREATE_ERROR,
  ADMIN_RESERVATION_NAME_PROMPT,
  ADMIN_RESERVATION_NAME_SEARCH_LABEL,
  ADMIN_RESERVATION_PHONE_PLACEHOLDER,
  ADMIN_RESERVATION_PHONE_PROMPT,
  ADMIN_RESERVATION_SUBMIT_BUTTON,
  ADMIN_RESERVATION_SUBMITTING_LABEL,
  ADMIN_RESERVATION_USER_SEARCH_MIN_CHARS,
  ADMIN_RESERVATION_USER_SEARCH_MIN_PHONE_DIGITS,
  identityFromAdminGuestInput,
  identityFromCatalogMember,
  type AdminReservationGuestIdentity,
  type AdminReservationRegisterStep,
} from "@/domain/admin-reservation-register";
import type { AdminUser } from "@/domain/admin-user";
import {
  formatPhoneDisplay,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
} from "@/domain/auth";
import {
  CATCHTABLE_ANALYZE_BUTTON,
  CATCHTABLE_BUTTON_LABEL,
  CATCHTABLE_CANCEL_CONFIRM_BUTTON,
  CATCHTABLE_CANCEL_DISMISS_BUTTON,
  CATCHTABLE_CANCEL_DONE_TEXT,
  CATCHTABLE_CANCEL_PICK_PROMPT,
  CATCHTABLE_DIRECT_REGISTER_BUTTON,
  CATCHTABLE_LEAD_EXCEPTION_CANCEL_BUTTON,
  CATCHTABLE_LEAD_EXCEPTION_PROCEED_BUTTON,
  CATCHTABLE_PASTE_PROMPT,
  CATCHTABLE_PARSE_FAIL_TEXT,
  CATCHTABLE_REGISTER_CONFIRM_BUTTON,
  CATCHTABLE_STORE_CHECK_DISMISS_BUTTON,
  CATCHTABLE_STORE_CHECK_TITLE,
  CATCHTABLE_STORE_MISMATCH_MESSAGE_PREFIX,
  CATCHTABLE_STORE_MISMATCH_SELECTED_PREFIX,
  CATCHTABLE_STORE_MISMATCH_SUFFIX,
  catchtableStoreMismatchNames,
  formatCatchtableSlotBlockedText,
  catchtableSlotBlockReasonLabel,
  type CatchtableReservationDraft,
} from "@/domain/catchtable-message";
import {
  createEmptySpaceBooking,
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import type { ReservationSummaryFields } from "@/domain/reservation-chat";
import { routes } from "@/lib/routes";

const ReservationDateCalendar = dynamic(
  () =>
    import("@/components/reservation-chat/reservation-date-calendar").then(
      (m) => m.ReservationDateCalendar,
    ),
  { ssr: false },
);

const ReservationSummaryCard = dynamic(
  () =>
    import("@/components/reservation-chat/reservation-summary-card").then(
      (m) => m.ReservationSummaryCard,
    ),
  { ssr: false },
);

type CatchtableCancelMatch = {
  guestEmail: string;
  guestNickname: string;
  contactPhone: string;
  dateKey: string;
  time: string;
  partySize: number;
  spaceName: string;
  summary: ReservationSummaryFields;
};

type AdminReservationRegisterModalProps = {
  open: boolean;
  spaceId: string;
  spaceName: string;
  onClose: () => void;
};

type SearchHit = Pick<AdminUser, "email" | "nickname" | "phone" | "grade">;

/** Same height / focus as 매장 정보 매장명칭 (`auth-input` border emphasis, no double outline). */
const FIELD_INPUT_CLASS =
  "auth-input box-border w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted disabled:bg-rsvd-bg disabled:text-rsvd-text-muted";
const FIELD_INPUT_FLEX_CLASS =
  "auth-input box-border min-w-0 flex-1 rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted disabled:bg-rsvd-bg disabled:text-rsvd-text-muted";

/** Scroll within the modal list only (avoid page-level scrollIntoView). */
function scrollListChildIntoView(
  list: HTMLElement,
  child: HTMLElement,
  align: "start" | "end" = "start",
  behavior: ScrollBehavior = "smooth",
  extraOffset = 0,
) {
  const listRect = list.getBoundingClientRect();
  const childRect = child.getBoundingClientRect();
  const childTopInList = childRect.top - listRect.top + list.scrollTop;
  const nextTop =
    align === "end"
      ? childTopInList +
        child.offsetHeight -
        list.clientHeight +
        12 +
        extraOffset
      : childTopInList - 8 + extraOffset;
  const maxTop = Math.max(0, list.scrollHeight - list.clientHeight);
  list.scrollTo({
    top: Math.max(0, Math.min(nextTop, maxTop)),
    behavior,
  });
}

export function AdminReservationRegisterModal({
  open,
  spaceId,
  spaceName,
  onClose,
}: AdminReservationRegisterModalProps) {
  const router = useRouter();
  const { startChat } = useReservationChat();
  const listRef = useRef<HTMLDivElement | null>(null);
  const namePromptRef = useRef<HTMLDivElement | null>(null);
  const namePanelRef = useRef<HTMLDivElement | null>(null);
  const phonePromptRef = useRef<HTMLDivElement | null>(null);
  const phonePanelRef = useRef<HTMLDivElement | null>(null);
  const slotSectionRef = useRef<HTMLDivElement | null>(null);
  const slotActionRef = useRef<HTMLButtonElement | null>(null);
  const catchtableAnalyzeRef = useRef<HTMLButtonElement | null>(null);
  const [step, setStep] = useState<AdminReservationRegisterStep>("confirm");
  /** Extra list padding while the soft keyboard covers the modal bottom. */
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<AdminReservationGuestIdentity | null>(
    null,
  );
  const [confirmedName, setConfirmedName] = useState<string | null>(null);
  const [confirmedPhone, setConfirmedPhone] = useState<string | null>(null);
  const [booking, setBooking] = useState<SpaceBookingRules>(createEmptySpaceBooking);
  const [occupancy, setOccupancy] = useState<ReservationOccupancyMap>({});
  const [closures, setClosures] = useState<ReservationSlotClosureMap>({});
  const [contextSpaceName, setContextSpaceName] = useState(spaceName);
  const [contextLoading, setContextLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [selectedPartySize, setSelectedPartySize] = useState<number | null>(
    null,
  );
  const [timeConfirmed, setTimeConfirmed] = useState(false);
  const [partyConfirmed, setPartyConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [catchtableMessage, setCatchtableMessage] = useState("");
  const [catchtableAnalyzing, setCatchtableAnalyzing] = useState(false);
  const [catchtableDraft, setCatchtableDraft] =
    useState<CatchtableReservationDraft | null>(null);
  const [catchtableSummary, setCatchtableSummary] =
    useState<ReservationSummaryFields | null>(null);
  const [catchtableMatches, setCatchtableMatches] = useState<
    CatchtableCancelMatch[]
  >([]);
  const [catchtableSelectedMatch, setCatchtableSelectedMatch] =
    useState<CatchtableCancelMatch | null>(null);
  const [catchtableLeadPrompt, setCatchtableLeadPrompt] = useState<string | null>(
    null,
  );
  const [catchtableIgnoreLeadDays, setCatchtableIgnoreLeadDays] = useState(false);
  const [storeMismatch, setStoreMismatch] = useState<{
    selectedStoreName: string;
    messageStoreName: string;
  } | null>(null);

  function resetCatchtableState() {
    setCatchtableMessage("");
    setCatchtableAnalyzing(false);
    setCatchtableDraft(null);
    setCatchtableSummary(null);
    setCatchtableMatches([]);
    setCatchtableSelectedMatch(null);
    setCatchtableLeadPrompt(null);
    setCatchtableIgnoreLeadDays(false);
    setStoreMismatch(null);
  }

  function resetToConfirm(notice?: string | null) {
    resetCatchtableState();
    setStep("confirm");
    setError(notice ?? null);
    setSubmitting(false);
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    setStep("confirm");
    setNameInput("");
    setPhoneInput("");
    setSearchQuery("");
    setSearchOpen(false);
    setSearchHits([]);
    setSelected(null);
    setConfirmedName(null);
    setConfirmedPhone(null);
    setSelectedDate(null);
    setSelectedTime(null);
    setSelectedPartySize(null);
    setTimeConfirmed(false);
    setPartyConfirmed(false);
    setError(null);
    setSubmitting(false);
    resetCatchtableState();
    setContextSpaceName(spaceName);
  }, [open, spaceId, spaceName]);

  useEffect(() => {
    if (!open || !searchOpen || step !== "name") {
      return;
    }
    const q = searchQuery.trim();
    const phoneDigits = normalizePhone(q);
    const queryReady =
      q.length >= ADMIN_RESERVATION_USER_SEARCH_MIN_CHARS ||
      phoneDigits.length >= ADMIN_RESERVATION_USER_SEARCH_MIN_PHONE_DIGITS;
    if (!queryReady) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      void (async () => {
        try {
          const params = new URLSearchParams({
            spaceId,
            q,
          });
          const response = await fetch(
            `/api/owner/admin-reservations/users?${params}`,
            { credentials: "same-origin", signal: controller.signal },
          );
          const data = (await response.json()) as {
            ok?: boolean;
            users?: SearchHit[];
          };
          setSearchHits(response.ok && data.ok && data.users ? data.users : []);
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          setSearchHits([]);
        } finally {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        }
      })();
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, searchOpen, searchQuery, step, spaceId]);

  useEffect(() => {
    if (!open || step !== "slot") {
      return;
    }
    const controller = new AbortController();
    setContextLoading(true);
    void (async () => {
      try {
        const response = await fetch(
          `/api/owner/admin-reservations/context?spaceId=${encodeURIComponent(spaceId)}`,
          { credentials: "same-origin", signal: controller.signal },
        );
        const data = (await response.json()) as {
          ok?: boolean;
          spaceName?: string;
          booking?: SpaceBookingRules;
          occupancy?: ReservationOccupancyMap;
          closures?: ReservationSlotClosureMap;
          error?: string;
        };
        if (controller.signal.aborted) {
          return;
        }
        if (!response.ok || !data.ok || !data.booking) {
          setError(data.error ?? "예약 일시를 불러오지 못했습니다.");
          setContextLoading(false);
          return;
        }
        setBooking(data.booking);
        setOccupancy(data.occupancy ?? {});
        setClosures(data.closures ?? {});
        if (data.spaceName) {
          setContextSpaceName(data.spaceName);
        }
        setContextLoading(false);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setError("예약 일시를 불러오지 못했습니다.");
          setContextLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [open, step, spaceId]);

  useEffect(() => {
    if (!open || submitting) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  useEffect(() => {
    if (!open) {
      setKeyboardInset(0);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      return;
    }
    function syncKeyboardInset() {
      const viewport = window.visualViewport;
      if (!viewport) {
        return;
      }
      const inset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      setKeyboardInset(inset > 48 ? inset : 0);
    }
    syncKeyboardInset();
    vv.addEventListener("resize", syncKeyboardInset);
    vv.addEventListener("scroll", syncKeyboardInset);
    return () => {
      vv.removeEventListener("resize", syncKeyboardInset);
      vv.removeEventListener("scroll", syncKeyboardInset);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    let timeoutId = 0;

    function scrollActiveStep(behavior: ScrollBehavior = "smooth") {
      const list = listRef.current;
      if (!list || cancelled) {
        return;
      }
      if (step === "name") {
        const target = namePanelRef.current ?? namePromptRef.current;
        if (target) {
          scrollListChildIntoView(list, target, "start", behavior);
        }
        return;
      }
      if (step === "phone") {
        // Pin phone prompt (+ input card) near the top so 확인 clears the keyboard.
        const target = phonePromptRef.current ?? phonePanelRef.current;
        if (target) {
          scrollListChildIntoView(list, target, "start", behavior);
        }
        return;
      }
      if (step === "slot" || step === "submitting") {
        if (partyConfirmed && slotActionRef.current) {
          scrollListChildIntoView(list, slotActionRef.current, "end", behavior);
          return;
        }
        if ((timeConfirmed || selectedDate) && slotActionRef.current) {
          scrollListChildIntoView(list, slotActionRef.current, "end", behavior);
          return;
        }
        if (slotSectionRef.current) {
          scrollListChildIntoView(list, slotSectionRef.current, "start", behavior);
        }
      }
    }

    // Wait for step DOM + paddingBottom (keyboard) to settle, then scroll twice.
    const frame = window.requestAnimationFrame(() => {
      scrollActiveStep("smooth");
      timeoutId = window.setTimeout(() => {
        scrollActiveStep("smooth");
      }, keyboardInset > 0 ? 120 : 60);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeoutId);
    };
  }, [
    open,
    step,
    searchOpen,
    searchHits.length,
    error,
    contextLoading,
    selectedDate,
    selectedTime,
    selectedPartySize,
    timeConfirmed,
    partyConfirmed,
    keyboardInset,
  ]);

  if (!open) {
    return null;
  }

  const nameLocked = Boolean(selected?.nameLocked);
  const displayName = nameLocked ? selected?.guestNickname ?? "" : nameInput;

  function resolveNameReady(): boolean {
    if (selected?.source === "member" && selected.guestNickname.trim()) {
      return true;
    }
    return nameInput.trim().length > 0;
  }

  function resolveIdentity(): AdminReservationGuestIdentity | null {
    if (selected?.source === "member") {
      const phone = isValidPhone(phoneInput)
        ? phoneInput
        : selected.contactPhone;
      if (!isValidPhone(phone)) {
        return null;
      }
      return {
        ...selected,
        contactPhone: phone.replace(/\D/g, ""),
      };
    }
    return identityFromAdminGuestInput({
      name: confirmedName || nameInput,
      phone: phoneInput,
    });
  }

  function handleSelectMember(hit: SearchHit) {
    const identity = identityFromCatalogMember({
      id: hit.email,
      email: hit.email,
      joinedAt: "",
      nickname: hit.nickname,
      phone: hit.phone,
      grade: hit.grade,
    });
    setSelected(identity);
    setNameInput(identity.guestNickname);
    setPhoneInput(
      identity.contactPhone ? formatPhoneDisplay(identity.contactPhone) : "",
    );
    setSearchOpen(false);
    setSearchQuery("");
    setSearchHits([]);
    setError(null);
  }

  function handleClearMember() {
    setSelected(null);
    setNameInput("");
    setPhoneInput("");
  }

  function handleConfirmName() {
    if (!resolveNameReady()) {
      setError("예약자 성함을 입력해 주세요.");
      return;
    }
    const nick = (
      selected?.nameLocked ? selected.guestNickname : nameInput
    ).trim();
    setConfirmedName(nick);
    setNameInput(nick);
    if (selected?.source === "member" && selected.contactPhone && !phoneInput) {
      setPhoneInput(formatPhoneDisplay(selected.contactPhone));
    }
    setSearchOpen(false);
    setError(null);
    setStep("phone");
  }

  function handleConfirmPhone() {
    if (!isValidPhone(phoneInput)) {
      setError("연락처를 확인해 주세요.");
      return;
    }
    const identity = resolveIdentity();
    if (!identity) {
      setError("예약자 성함과 연락처를 확인해 주세요.");
      return;
    }
    setSelected(identity);
    setConfirmedPhone(formatPhoneDisplay(identity.contactPhone));
    setPhoneInput(formatPhoneDisplay(identity.contactPhone));
    setError(null);
    setStep("slot");
  }

  /** Phone step → name step (keep typed name / member selection). */
  function handleBackFromPhone() {
    if (submitting) {
      return;
    }
    setConfirmedName(null);
    setConfirmedPhone(null);
    setError(null);
    setStep("name");
  }

  /** Slot step → phone step (clear slot picks; keep phone input). */
  function handleBackFromSlot() {
    if (submitting) {
      return;
    }
    setConfirmedPhone(null);
    setSelectedDate(null);
    setSelectedTime(null);
    setSelectedPartySize(null);
    setTimeConfirmed(false);
    setPartyConfirmed(false);
    setError(null);
    setStep("phone");
  }

  async function handleSubmit() {
    const identity = resolveIdentity();
    if (
      !identity ||
      !selectedDate ||
      !selectedTime ||
      selectedPartySize == null ||
      submitting
    ) {
      return;
    }
    setSubmitting(true);
    setStep("submitting");
    setError(null);
    try {
      const response = await fetch("/api/owner/admin-reservations", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spaceId,
          guestEmail: identity.guestEmail,
          guestNickname: identity.guestNickname,
          contactPhone: identity.contactPhone,
          dateKey: selectedDate,
          time: selectedTime,
          partySize: selectedPartySize,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        request?: {
          guestEmail?: string;
          guestNickname?: string;
          spaceName?: string;
          adminRegistered?: boolean;
        };
      };
      if (!response.ok || !data.ok || !data.request?.guestEmail) {
        setError(data.error ?? ADMIN_RESERVATION_CREATE_ERROR);
        setSubmitting(false);
        setStep("slot");
        return;
      }
      openRegisteredChat(data.request, identity.guestNickname);
    } catch {
      setError(ADMIN_RESERVATION_CREATE_ERROR);
      setSubmitting(false);
      setStep("slot");
    }
  }

  function openRegisteredChat(
    request: {
      guestEmail?: string;
      guestNickname?: string;
      spaceName?: string;
    },
    fallbackNickname: string,
  ) {
    const guestEmail = normalizeEmail(request.guestEmail || "");
    if (!guestEmail) {
      return;
    }
    const nick = request.guestNickname?.trim() || fallbackNickname;
    startChat({
      spaceId,
      spaceName: request.spaceName?.trim() || contextSpaceName || spaceName,
      asOwner: true,
      guestEmail,
      applicantNickname: nick,
      adminRegistered: true,
      fromDashboard: true,
    });
    onClose();
    router.push(routes.spaceDetail(spaceId));
  }

  async function handleCatchtableAnalyze() {
    if (catchtableAnalyzing || submitting) {
      return;
    }
    const message = catchtableMessage.trim();
    if (!message) {
      setError(CATCHTABLE_PARSE_FAIL_TEXT);
      return;
    }
    setCatchtableAnalyzing(true);
    setError(null);
    try {
      const response = await fetch(
        "/api/owner/admin-reservations/catchtable/analyze",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ spaceId, message }),
        },
      );
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        parseFailed?: boolean;
        slotBlocked?: boolean;
        storeMismatch?: boolean;
        selectedStoreName?: string;
        messageStoreName?: string;
        kind?: "create" | "cancel";
        draft?: CatchtableReservationDraft;
        summary?: ReservationSummaryFields;
        matches?: CatchtableCancelMatch[];
        leadDayException?: { prompt?: string };
      };
      if (data.storeMismatch) {
        setStoreMismatch({
          selectedStoreName: data.selectedStoreName?.trim() || spaceName,
          messageStoreName: data.messageStoreName?.trim() || "매장",
        });
        return;
      }
      if (!response.ok || !data.ok) {
        resetToConfirm(data.error ?? CATCHTABLE_PARSE_FAIL_TEXT);
        return;
      }
      if (data.kind === "create" && data.draft && data.summary) {
        setCatchtableDraft(data.draft);
        setCatchtableSummary(data.summary);
        const leadPrompt = data.leadDayException?.prompt?.trim() || "";
        if (leadPrompt) {
          setCatchtableLeadPrompt(leadPrompt);
          setCatchtableIgnoreLeadDays(false);
          setStep("catchtable-lead-exception");
          return;
        }
        setCatchtableLeadPrompt(null);
        setCatchtableIgnoreLeadDays(false);
        setStep("catchtable-confirm-create");
        return;
      }
      if (data.kind === "cancel" && data.draft && data.matches) {
        setCatchtableDraft(data.draft);
        setCatchtableMatches(data.matches);
        if (data.matches.length === 1) {
          setCatchtableSelectedMatch(data.matches[0] ?? null);
          setCatchtableSummary(data.matches[0]?.summary ?? null);
          setStep("catchtable-confirm-cancel");
        } else {
          setCatchtableSelectedMatch(null);
          setCatchtableSummary(null);
          setStep("catchtable-pick-cancel");
        }
        return;
      }
      resetToConfirm(CATCHTABLE_PARSE_FAIL_TEXT);
    } catch {
      resetToConfirm(CATCHTABLE_PARSE_FAIL_TEXT);
    } finally {
      setCatchtableAnalyzing(false);
    }
  }

  async function handleCatchtableRegisterConfirm() {
    if (!catchtableDraft || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        "/api/owner/admin-reservations/catchtable/register",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            spaceId,
            message: catchtableMessage,
            ...catchtableDraft,
            ...(catchtableIgnoreLeadDays ? { ignoreLeadDays: true } : {}),
          }),
        },
      );
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        storeMismatch?: boolean;
        selectedStoreName?: string;
        messageStoreName?: string;
        request?: {
          guestEmail?: string;
          guestNickname?: string;
          spaceName?: string;
        };
      };
      if (data.storeMismatch) {
        setStoreMismatch({
          selectedStoreName: data.selectedStoreName?.trim() || spaceName,
          messageStoreName: data.messageStoreName?.trim() || "매장",
        });
        return;
      }
      if (!response.ok || !data.ok || !data.request?.guestEmail) {
        resetToConfirm(data.error ?? ADMIN_RESERVATION_CREATE_ERROR);
        return;
      }
      openRegisteredChat(
        data.request,
        catchtableSummary?.nickname || catchtableDraft.guestName,
      );
    } catch {
      resetToConfirm(ADMIN_RESERVATION_CREATE_ERROR);
    } finally {
      setSubmitting(false);
    }
  }

  function handlePickCatchtableMatch(match: CatchtableCancelMatch) {
    setCatchtableSelectedMatch(match);
    setCatchtableSummary(match.summary);
    setError(null);
    setStep("catchtable-confirm-cancel");
  }

  async function handleCatchtableCancelConfirm() {
    const match = catchtableSelectedMatch;
    if (!match || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        "/api/owner/admin-reservations/catchtable/cancel",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            spaceId,
            guestEmail: match.guestEmail,
            message: catchtableMessage,
          }),
        },
      );
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        doneText?: string;
        storeMismatch?: boolean;
        selectedStoreName?: string;
        messageStoreName?: string;
      };
      if (data.storeMismatch) {
        setStoreMismatch({
          selectedStoreName: data.selectedStoreName?.trim() || spaceName,
          messageStoreName: data.messageStoreName?.trim() || "매장",
        });
        return;
      }
      if (!response.ok || !data.ok) {
        resetToConfirm(data.error ?? "예약 취소를 처리할 수 없습니다.");
        return;
      }
      setStep("catchtable-cancel-done");
      setError(null);
    } catch {
      resetToConfirm("예약 취소를 처리할 수 없습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-3"
      role="dialog"
      aria-modal="true"
      aria-label={ADMIN_RESERVATION_CHIP_LABEL}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="flex h-[90dvh] w-full max-w-[456px] flex-col overflow-hidden rounded-2xl border border-rsvd-border bg-rsvd-bg shadow-2xl"
        style={
          step === "catchtable-paste" && keyboardInset > 0
            ? // Lift sticky analyze footer above soft keyboard / clipboard sheet.
              { paddingBottom: keyboardInset }
            : undefined
        }
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-rsvd-border bg-rsvd-surface px-4">
          <h2 className="min-w-0 truncate text-sm font-medium text-rsvd-text">
            {ADMIN_RESERVATION_CHIP_LABEL}
          </h2>
          <button
            type="button"
            aria-label="닫기"
            disabled={submitting}
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rsvd-text-muted transition hover:bg-rsvd-bg hover:text-rsvd-text disabled:opacity-50"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div
          ref={listRef}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
          style={{
            // Room to scroll older prompts off-screen while the keyboard overlays.
            paddingBottom:
              step === "catchtable-paste"
                ? // Extra scroll room inside the list (footer is sticky separately).
                  "1rem"
                : step === "phone" ||
                    step === "slot" ||
                    step === "submitting"
                  ? `max(1rem, ${keyboardInset || 160}px)`
                  : undefined,
          }}
        >
          {step === "confirm" ? (
            <div className="flex flex-col gap-3">
              {error ? (
                <>
                  <p className="text-sm text-rsvd-danger" role="alert">
                    {error}
                  </p>
                  <hr className="border-0 border-t border-rsvd-border" />
                </>
              ) : null}
              <p className="text-sm text-rsvd-text">
                {ADMIN_RESERVATION_CONFIRM_PROMPT}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetCatchtableState();
                    setError(null);
                    setStep("catchtable-paste");
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-surface text-sm font-medium text-rsvd-brand hover:bg-rsvd-tint"
                >
                  {CATCHTABLE_BUTTON_LABEL}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetCatchtableState();
                    setError(null);
                    setStep("name");
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong"
                >
                  {CATCHTABLE_DIRECT_REGISTER_BUTTON}
                </button>
              </div>
            </div>
          ) : null}

          {step === "catchtable-paste" ? (
            <div className="flex flex-col gap-3">
              <SystemPrompt
                text={CATCHTABLE_PASTE_PROMPT}
                onDismiss={() => resetToConfirm()}
              />
              <textarea
                value={catchtableMessage}
                onChange={(event) => setCatchtableMessage(event.target.value)}
                onPaste={(event) => {
                  const textarea = event.currentTarget;
                  // Keep pasted content scrolled inside the field; analyze CTA
                  // stays in the sticky footer above the keyboard.
                  window.requestAnimationFrame(() => {
                    window.setTimeout(() => {
                      textarea.scrollTop = textarea.scrollHeight;
                    }, 40);
                  });
                }}
                rows={8}
                disabled={catchtableAnalyzing}
                placeholder="카카오톡 수신 메세지 전체"
                className={`${FIELD_INPUT_CLASS} max-h-[min(42dvh,20rem)] min-h-[10rem] resize-y overflow-y-auto leading-relaxed`}
                aria-label={CATCHTABLE_PASTE_PROMPT}
              />
            </div>
          ) : null}

          {step === "catchtable-lead-exception" && catchtableLeadPrompt ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-rsvd-text">{catchtableLeadPrompt}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    resetToConfirm(
                      formatCatchtableSlotBlockedText(
                        catchtableSlotBlockReasonLabel("lead_days"),
                      ),
                    )
                  }
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
                >
                  {CATCHTABLE_LEAD_EXCEPTION_CANCEL_BUTTON}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setCatchtableIgnoreLeadDays(true);
                    setError(null);
                    setStep("catchtable-confirm-create");
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong"
                >
                  {CATCHTABLE_LEAD_EXCEPTION_PROCEED_BUTTON}
                </button>
              </div>
            </div>
          ) : null}

          {step === "catchtable-confirm-create" && catchtableSummary ? (
            <div className="flex flex-col gap-3">
              <ReservationSummaryCard
                fields={catchtableSummary}
                variant="request"
                requested
                emphasized
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  void handleCatchtableRegisterConfirm();
                }}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {submitting
                  ? ADMIN_RESERVATION_SUBMITTING_LABEL
                  : CATCHTABLE_REGISTER_CONFIRM_BUTTON}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  resetToConfirm(
                    catchtableIgnoreLeadDays
                      ? formatCatchtableSlotBlockedText(
                          catchtableSlotBlockReasonLabel("lead_days"),
                        )
                      : null,
                  )
                }
                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                취소
              </button>
            </div>
          ) : null}

          {step === "catchtable-pick-cancel" ? (
            <div className="flex flex-col gap-3">
              <SystemPrompt
                text={CATCHTABLE_CANCEL_PICK_PROMPT}
                onDismiss={() => resetToConfirm()}
              />
              <ul className="flex flex-col gap-2" aria-label="취소 대상 목록">
                {catchtableMatches.map((match) => (
                  <li key={match.guestEmail}>
                    <button
                      type="button"
                      onClick={() => handlePickCatchtableMatch(match)}
                      className="flex w-full flex-col gap-1 rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-left hover:bg-rsvd-tint"
                    >
                      <span className="text-sm font-medium text-rsvd-text">
                        {match.guestNickname}
                      </span>
                      <span className="text-xs text-rsvd-text-muted">
                        {match.dateKey} {match.time} · {match.partySize}명 ·{" "}
                        {match.contactPhone}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {step === "catchtable-confirm-cancel" && catchtableSummary ? (
            <div className="flex flex-col gap-3">
              <ReservationSummaryCard
                fields={catchtableSummary}
                variant="confirmed"
                emphasized
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  void handleCatchtableCancelConfirm();
                }}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {submitting ? "취소 중…" : CATCHTABLE_CANCEL_CONFIRM_BUTTON}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  catchtableMatches.length > 1
                    ? setStep("catchtable-pick-cancel")
                    : resetToConfirm()
                }
                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                {CATCHTABLE_CANCEL_DISMISS_BUTTON}
              </button>
            </div>
          ) : null}

          {step === "catchtable-cancel-done" ? (
            <div className="flex flex-col gap-3">
              {catchtableSummary ? (
                <ReservationSummaryCard
                  fields={catchtableSummary}
                  variant="confirmed"
                  cancelled
                />
              ) : null}
              <p className="text-sm text-rsvd-text" role="status">
                {CATCHTABLE_CANCEL_DONE_TEXT}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong"
              >
                닫기
              </button>
            </div>
          ) : null}

          {step === "name" ||
          step === "phone" ||
          step === "slot" ||
          step === "submitting" ? (
            <>
              <div ref={namePromptRef}>
                <SystemPrompt text={ADMIN_RESERVATION_NAME_PROMPT} />
              </div>
              {confirmedName ? (
                <CompletedValue label="예약자" value={confirmedName} />
              ) : step === "name" ? (
                <div
                  ref={namePanelRef}
                  className="w-full rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={displayName}
                      disabled={nameLocked}
                      onChange={(event) => {
                        setSelected(null);
                        setNameInput(event.target.value);
                      }}
                      onFocus={() => {
                        window.requestAnimationFrame(() => {
                          const list = listRef.current;
                          const target =
                            namePanelRef.current ?? namePromptRef.current;
                          if (list && target) {
                            scrollListChildIntoView(list, target, "start");
                          }
                        });
                      }}
                      className={FIELD_INPUT_FLEX_CLASS}
                      aria-label="예약자 성함"
                      autoComplete="off"
                    />
                    {nameLocked ? (
                      <button
                        type="button"
                        onClick={handleClearMember}
                        className="inline-flex shrink-0 items-center justify-center self-stretch rounded-xl border border-rsvd-border px-3 text-xs font-medium text-rsvd-text"
                      >
                        해제
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={ADMIN_RESERVATION_NAME_SEARCH_LABEL}
                        aria-pressed={searchOpen}
                        onClick={() => setSearchOpen((v) => !v)}
                        className="inline-flex shrink-0 items-center justify-center self-stretch rounded-xl border border-rsvd-border px-3 text-xs font-medium text-rsvd-text"
                      >
                        검색
                      </button>
                    )}
                  </div>

                  {searchOpen ? (
                    <div className="mt-2 flex flex-col gap-2 rounded-xl border border-rsvd-border bg-rsvd-bg p-2">
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="닉네임 / 성함 / 연락처 / 이메일"
                        className={FIELD_INPUT_CLASS}
                        aria-label="사용자 검색어"
                        autoComplete="off"
                      />
                      <ul
                        className="max-h-40 overflow-y-auto"
                        aria-label="검색 결과"
                      >
                        {searching ? (
                          <li className="px-2 py-2 text-xs text-rsvd-text-muted">
                            검색 중…
                          </li>
                        ) : searchHits.length === 0 ? (
                          <li className="px-2 py-2 text-xs text-rsvd-text-muted">
                            {searchQuery.trim()
                              ? "검색 결과가 없습니다."
                              : "검색어를 입력하세요."}
                          </li>
                        ) : (
                          searchHits.map((hit) => (
                            <li key={hit.email}>
                              <button
                                type="button"
                                onClick={() => handleSelectMember(hit)}
                                className="flex w-full flex-col gap-0.5 rounded-lg px-2 py-2 text-left hover:bg-rsvd-tint"
                              >
                                <span className="text-sm font-medium text-rsvd-text">
                                  {hit.nickname || hit.email}
                                </span>
                                <span className="text-[0.7rem] text-rsvd-text-muted">
                                  {hit.email}
                                  {hit.phone
                                    ? ` · ${formatPhoneDisplay(hit.phone)}`
                                    : ""}
                                </span>
                              </button>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={!resolveNameReady()}
                    onClick={handleConfirmName}
                    className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                  >
                    확인
                  </button>
                </div>
              ) : null}

              {confirmedName ? (
                <>
                  <div ref={phonePromptRef}>
                    <SystemPrompt
                      text={ADMIN_RESERVATION_PHONE_PROMPT}
                      onDismiss={
                        step === "phone" ? handleBackFromPhone : undefined
                      }
                      dismissLabel="성함 입력으로 돌아가기"
                    />
                  </div>
                  {confirmedPhone ? (
                    <CompletedValue label="연락처" value={confirmedPhone} />
                  ) : step === "phone" ? (
                    <div
                      ref={phonePanelRef}
                      className="w-full rounded-2xl border border-rsvd-border bg-rsvd-surface p-3"
                    >
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        value={phoneInput}
                        onChange={(event) => setPhoneInput(event.target.value)}
                        onFocus={() => {
                          window.requestAnimationFrame(() => {
                            const list = listRef.current;
                            const target =
                              phonePromptRef.current ?? phonePanelRef.current;
                            if (list && target) {
                              scrollListChildIntoView(list, target, "start");
                            }
                          });
                        }}
                        className={FIELD_INPUT_CLASS}
                        aria-label="연락처"
                        placeholder={ADMIN_RESERVATION_PHONE_PLACEHOLDER}
                      />
                      <button
                        type="button"
                        disabled={!isValidPhone(phoneInput)}
                        onClick={handleConfirmPhone}
                        className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                      >
                        확인
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}

              {confirmedPhone && (step === "slot" || step === "submitting") ? (
                <div ref={slotSectionRef} className="flex flex-col gap-3">
                  <SystemPrompt
                    text={`${contextSpaceName} 예약 일시를 선택하세요.`}
                    onDismiss={
                      step === "slot" ? handleBackFromSlot : undefined
                    }
                    dismissLabel="연락처 입력으로 돌아가기"
                  />
                  <div className="w-full rounded-2xl border border-rsvd-border bg-rsvd-surface p-3">
                    {contextLoading ? (
                      <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
                    ) : (
                      <ReservationDateCalendar
                        spaceName={contextSpaceName}
                        booking={booking}
                        occupancy={occupancy}
                        closures={closures}
                        selectedDate={selectedDate}
                        selectedTime={selectedTime}
                        selectedPartySize={selectedPartySize}
                        onSelectDate={(dateKey) => {
                          setSelectedDate(dateKey);
                          setSelectedTime(null);
                          setSelectedPartySize(null);
                          setTimeConfirmed(false);
                          setPartyConfirmed(false);
                        }}
                        onSelectTime={(time) => {
                          setSelectedTime(time);
                          setSelectedPartySize(null);
                          setTimeConfirmed(false);
                          setPartyConfirmed(false);
                        }}
                        onSelectPartySize={setSelectedPartySize}
                        onConfirmTime={() => {
                          if (selectedTime) {
                            setTimeConfirmed(true);
                          }
                        }}
                        onConfirmParty={() => {
                          if (selectedPartySize != null) {
                            setPartyConfirmed(true);
                          }
                        }}
                        timeConfirmed={timeConfirmed}
                        partyConfirmed={partyConfirmed}
                      />
                    )}
                    <button
                      ref={slotActionRef}
                      type="button"
                      disabled={
                        submitting ||
                        !partyConfirmed ||
                        !selectedDate ||
                        !selectedTime ||
                        selectedPartySize == null
                      }
                      onClick={() => {
                        void handleSubmit();
                      }}
                      className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                    >
                      {submitting
                        ? ADMIN_RESERVATION_SUBMITTING_LABEL
                        : ADMIN_RESERVATION_SUBMIT_BUTTON}
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {error && step !== "confirm" ? (
            <p className="text-sm text-rsvd-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        {step === "catchtable-paste" ? (
          <div className="shrink-0 border-t border-rsvd-border bg-rsvd-bg px-4 py-3">
            <button
              ref={catchtableAnalyzeRef}
              type="button"
              disabled={catchtableAnalyzing || !catchtableMessage.trim()}
              onClick={() => {
                void handleCatchtableAnalyze();
              }}
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {catchtableAnalyzing ? "분석 중…" : CATCHTABLE_ANALYZE_BUTTON}
            </button>
          </div>
        ) : null}
      </div>
      {storeMismatch ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 px-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="catchtable-store-check-title"
        >
          <div className="w-full max-w-[456px] rounded-2xl border border-rsvd-border bg-rsvd-surface px-4 py-4 shadow-2xl">
            <h2
              id="catchtable-store-check-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {CATCHTABLE_STORE_CHECK_TITLE}
            </h2>
            <p className="mt-3 text-sm text-rsvd-text">
              {CATCHTABLE_STORE_MISMATCH_SELECTED_PREFIX}
              <strong className="font-bold">
                {catchtableStoreMismatchNames(storeMismatch).selectedStoreName}
              </strong>
              {CATCHTABLE_STORE_MISMATCH_MESSAGE_PREFIX}
              <strong className="font-bold">
                {catchtableStoreMismatchNames(storeMismatch).messageStoreName}
              </strong>
              {CATCHTABLE_STORE_MISMATCH_SUFFIX}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong"
            >
              {CATCHTABLE_STORE_CHECK_DISMISS_BUTTON}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SystemPrompt({
  text,
  onDismiss,
  dismissLabel = "이전 단계로",
}: {
  text: string;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  return (
    <div className="flex max-w-[90%] items-start gap-2 rounded-2xl rounded-bl-md border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm leading-relaxed text-rsvd-text">
      <span className="min-w-0 flex-1">{text}</span>
      {onDismiss ? (
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-rsvd-text-muted transition hover:bg-rsvd-bg hover:text-rsvd-text"
        >
          <IconClose className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
}

function CompletedValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-rsvd-tint px-3.5 py-2.5 text-sm text-rsvd-text">
      <span className="text-rsvd-text-muted">{label}: </span>
      {value}
    </div>
  );
}
