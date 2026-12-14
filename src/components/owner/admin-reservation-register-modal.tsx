"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useReservationChat } from "@/components/reservation-chat/reservation-chat-context";
import { ReservationDateCalendar } from "@/components/reservation-chat/reservation-date-calendar";
import {
  ADMIN_RESERVATION_CHIP_LABEL,
  ADMIN_RESERVATION_CONFIRM_BUTTON,
  ADMIN_RESERVATION_CONFIRM_PROMPT,
  ADMIN_RESERVATION_CREATE_ERROR,
  ADMIN_RESERVATION_NAME_PROMPT,
  ADMIN_RESERVATION_NAME_SEARCH_LABEL,
  ADMIN_RESERVATION_PHONE_PROMPT,
  identityFromAdminGuestInput,
  identityFromCatalogMember,
  type AdminReservationGuestIdentity,
  type AdminReservationRegisterStep,
} from "@/domain/admin-reservation-register";
import {
  formatPhoneDisplay,
  isValidPhone,
  normalizeEmail,
} from "@/domain/auth";
import type { AdminUser } from "@/domain/admin-user";
import {
  createEmptySpaceBooking,
  type ReservationOccupancyMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import { routes } from "@/lib/routes";

type AdminReservationRegisterModalProps = {
  open: boolean;
  spaceId: string;
  spaceName: string;
  onClose: () => void;
};

type SearchHit = Pick<AdminUser, "email" | "nickname" | "phone" | "grade">;

export function AdminReservationRegisterModal({
  open,
  spaceId,
  spaceName,
  onClose,
}: AdminReservationRegisterModalProps) {
  const router = useRouter();
  const { startChat } = useReservationChat();
  const [step, setStep] = useState<AdminReservationRegisterStep>("confirm");
  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<AdminReservationGuestIdentity | null>(
    null,
  );
  const [booking, setBooking] = useState<SpaceBookingRules>(createEmptySpaceBooking);
  const [occupancy, setOccupancy] = useState<ReservationOccupancyMap>({});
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
    setSelectedDate(null);
    setSelectedTime(null);
    setSelectedPartySize(null);
    setTimeConfirmed(false);
    setPartyConfirmed(false);
    setError(null);
    setSubmitting(false);
    setContextSpaceName(spaceName);
  }, [open, spaceId, spaceName]);

  useEffect(() => {
    if (!open || !searchOpen) {
      return;
    }
    const q = searchQuery.trim();
    if (!q) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void (async () => {
        try {
          const response = await fetch(
            `/api/owner/admin-reservations/users?q=${encodeURIComponent(q)}`,
            { credentials: "same-origin" },
          );
          const data = (await response.json()) as {
            ok?: boolean;
            users?: SearchHit[];
          };
          if (cancelled) {
            return;
          }
          setSearchHits(response.ok && data.ok && data.users ? data.users : []);
        } catch {
          if (!cancelled) {
            setSearchHits([]);
          }
        } finally {
          if (!cancelled) {
            setSearching(false);
          }
        }
      })();
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, searchOpen, searchQuery]);

  useEffect(() => {
    if (!open || step !== "slot") {
      return;
    }
    let cancelled = false;
    setContextLoading(true);
    void (async () => {
      try {
        const response = await fetch(
          `/api/owner/admin-reservations/context?spaceId=${encodeURIComponent(spaceId)}`,
          { credentials: "same-origin" },
        );
        const data = (await response.json()) as {
          ok?: boolean;
          spaceName?: string;
          booking?: SpaceBookingRules;
          occupancy?: ReservationOccupancyMap;
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok || !data.booking) {
          setError(data.error ?? "예약 일시를 불러오지 못했습니다.");
          setContextLoading(false);
          return;
        }
        setBooking(data.booking);
        setOccupancy(data.occupancy ?? {});
        if (data.spaceName) {
          setContextSpaceName(data.spaceName);
        }
        setContextLoading(false);
      } catch {
        if (!cancelled) {
          setError("예약 일시를 불러오지 못했습니다.");
          setContextLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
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

  if (!open) {
    return null;
  }

  const nameLocked = Boolean(selected?.nameLocked);
  const displayName = nameLocked ? selected?.guestNickname ?? "" : nameInput;
  const displayPhone = phoneInput;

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
      name: nameInput,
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
      const guestEmail = normalizeEmail(data.request.guestEmail);
      const nick =
        data.request.guestNickname?.trim() || identity.guestNickname;
      startChat({
        spaceId,
        spaceName: data.request.spaceName?.trim() || contextSpaceName || spaceName,
        asOwner: true,
        guestEmail,
        applicantNickname: nick,
        adminRegistered: true,
        fromDashboard: true,
      });
      onClose();
      router.push(routes.spaceDetail(spaceId));
    } catch {
      setError(ADMIN_RESERVATION_CREATE_ERROR);
      setSubmitting(false);
      setStep("slot");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-0 sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={ADMIN_RESERVATION_CHIP_LABEL}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-t-2xl border border-rsvd-border bg-rsvd-surface p-4 shadow-lg sm:rounded-2xl">
        {step === "confirm" ? (
          <>
            <p className="text-sm font-medium text-rsvd-text">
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
                onClick={() => setStep("identity")}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong"
              >
                {ADMIN_RESERVATION_CONFIRM_BUTTON}
              </button>
            </div>
          </>
        ) : null}

        {step === "identity" ? (
          <>
            <p className="text-sm font-medium text-rsvd-text">
              {ADMIN_RESERVATION_NAME_PROMPT}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={displayName}
                disabled={nameLocked}
                onChange={(event) => {
                  setSelected(null);
                  setNameInput(event.target.value);
                }}
                className="h-11 min-w-0 flex-1 rounded-xl border border-rsvd-border bg-rsvd-surface px-3 text-sm text-rsvd-text outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--rsvd-focus)] disabled:bg-rsvd-bg disabled:text-rsvd-text-muted"
                aria-label="예약자 성함"
                autoComplete="off"
              />
              {nameLocked ? (
                <button
                  type="button"
                  onClick={handleClearMember}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-rsvd-border px-3 text-xs font-medium text-rsvd-text"
                >
                  해제
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={ADMIN_RESERVATION_NAME_SEARCH_LABEL}
                  aria-pressed={searchOpen}
                  onClick={() => setSearchOpen((v) => !v)}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-rsvd-border px-3 text-xs font-medium text-rsvd-text"
                >
                  검색
                </button>
              )}
            </div>

            {searchOpen ? (
              <div className="flex flex-col gap-2 rounded-xl border border-rsvd-border bg-rsvd-bg p-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="닉네임 / 성함 / 연락처 / 이메일"
                  className="h-10 w-full rounded-lg border border-rsvd-border bg-rsvd-surface px-3 text-sm text-rsvd-text outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--rsvd-focus)]"
                  aria-label="사용자 검색어"
                  autoComplete="off"
                />
                <ul className="max-h-40 overflow-y-auto" aria-label="검색 결과">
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

            <p className="text-sm font-medium text-rsvd-text">
              {ADMIN_RESERVATION_PHONE_PROMPT}
            </p>
            <input
              type="tel"
              value={displayPhone}
              onChange={(event) => setPhoneInput(event.target.value)}
              className="h-11 w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3 text-sm text-rsvd-text outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--rsvd-focus)]"
              aria-label="연락처"
              autoComplete="tel"
            />

            {error ? (
              <p className="text-sm text-rsvd-danger" role="alert">
                {error}
              </p>
            ) : null}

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
                disabled={!resolveIdentity()}
                onClick={() => {
                  const identity = resolveIdentity();
                  if (!identity) {
                    setError("예약자 성함과 연락처를 확인해 주세요.");
                    return;
                  }
                  setSelected(identity);
                  setNameInput(identity.guestNickname);
                  setPhoneInput(formatPhoneDisplay(identity.contactPhone));
                  setError(null);
                  setStep("slot");
                }}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                다음
              </button>
            </div>
          </>
        ) : null}

        {step === "slot" || step === "submitting" ? (
          <>
            <p className="text-sm font-medium text-rsvd-text">
              {contextSpaceName} · 예약 일시
            </p>
            {contextLoading ? (
              <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
            ) : (
              <ReservationDateCalendar
                spaceName={contextSpaceName}
                booking={booking}
                occupancy={occupancy}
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

            {error ? (
              <p className="text-sm text-rsvd-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setStep("identity");
                  setError(null);
                }}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text disabled:opacity-60"
              >
                이전
              </button>
              <button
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
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {submitting ? "등록 중…" : "예약 등록"}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
