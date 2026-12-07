"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { IconCopy, IconCopyArrow, IconPlus } from "@/components/admin/admin-icons";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  addOneHourToTimeString,
  cloneDaySlots,
  createEmptySlot,
  formatSlotSummary,
  isTimeRangeEndBeforeStart,
  sortTimeSlotsByStart,
  timeSlotOverlapsAny,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS,
  type AdminSpace,
  type TimeSlot,
  type WeekdayKey,
} from "@/domain/admin-space";
import { routes } from "@/lib/routes";

type AdminHoursEditorProps = {
  space: AdminSpace;
  /** Defaults to admin hours API. */
  savePath?: string;
  /** Admin list chrome; owner pages supply their own title. */
  showHeader?: boolean;
};

const SLOT_ADD_WARNING_MS = 3000;

/** Draft keeps interval/max as strings so the user can clear the field while typing. */
type SlotDraft = Omit<TimeSlot, "intervalMinutes" | "maxReservations"> & {
  intervalMinutes: string;
  maxReservations: string;
};

function createEmptySlotDraft(): SlotDraft {
  const slot = createEmptySlot();
  return {
    ...slot,
    intervalMinutes: String(slot.intervalMinutes),
    maxReservations: String(slot.maxReservations),
  };
}

function slotToDraft(slot: TimeSlot): SlotDraft {
  return {
    ...slot,
    intervalMinutes: String(slot.intervalMinutes),
    maxReservations: String(slot.maxReservations),
  };
}

function slotsEqual(a: TimeSlot[], b: TimeSlot[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function withSortedDayHours(
  hours: AdminSpace["weeklyHours"],
): AdminSpace["weeklyHours"] {
  const next = { ...hours };
  for (const day of WEEKDAY_KEYS) {
    next[day] = { slots: sortTimeSlotsByStart(hours[day]?.slots ?? []) };
  }
  return next;
}

export function AdminHoursEditor({
  space,
  savePath,
  showHeader = true,
}: AdminHoursEditorProps) {
  const hoursSavePath =
    savePath ?? `/api/admin/spaces/${space.id}/hours`;
  const [savedHours, setSavedHours] = useState(() =>
    withSortedDayHours(space.weeklyHours),
  );
  const [draftHours, setDraftHours] = useState(() =>
    withSortedDayHours(space.weeklyHours),
  );
  const [error, setError] = useState<string | null>(null);
  const [savingDay, setSavingDay] = useState<WeekdayKey | null>(null);

  function updateDaySlots(day: WeekdayKey, slots: TimeSlot[]) {
    setDraftHours((current) => ({
      ...current,
      [day]: { slots: sortTimeSlotsByStart(slots) },
    }));
  }

  function copyFromPrevious(day: WeekdayKey) {
    const index = WEEKDAY_KEYS.indexOf(day);
    if (index <= 0) {
      return;
    }
    const previous = WEEKDAY_KEYS[index - 1];
    updateDaySlots(day, cloneDaySlots(draftHours[previous].slots, day));
  }

  async function saveDay(day: WeekdayKey) {
    setError(null);
    setSavingDay(day);
    try {
      const response = await fetch(hoursSavePath, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          day,
          slots: sortTimeSlotsByStart(draftHours[day].slots),
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        space?: AdminSpace;
      };
      if (!response.ok || !data.ok || !data.space) {
        setError(data.error ?? "저장에 실패했습니다.");
        setSavingDay(null);
        return;
      }
      const sortedHours = withSortedDayHours(data.space.weeklyHours);
      setSavedHours(sortedHours);
      setDraftHours((current) => ({
        ...current,
        [day]: sortedHours[day],
      }));
      setSavingDay(null);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSavingDay(null);
    }
  }

  return (
    <div>
      {showHeader ? (
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-lg font-medium text-rsvd-text">
            영업 시간{" "}
            <span className="font-normal text-rsvd-text-muted">/ {space.name}</span>
          </h1>
          <Link
            href={routes.adminSpaces}
            className="text-sm text-rsvd-text-muted transition hover:text-rsvd-brand"
          >
            ← 공간 목록
          </Link>
        </div>
      ) : null}

      {error ? (
        <p className="mb-4 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="space-y-4">
        {WEEKDAY_KEYS.map((day) => (
          <DayCard
            key={day}
            day={day}
            slots={draftHours[day].slots}
            dirty={!slotsEqual(draftHours[day].slots, savedHours[day].slots)}
            saving={savingDay === day}
            onChangeSlots={(slots) => updateDaySlots(day, slots)}
            onCopy={day === "mon" ? undefined : () => copyFromPrevious(day)}
            onSave={() => {
              void saveDay(day);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function DayCard({
  day,
  slots,
  dirty,
  saving,
  onChangeSlots,
  onCopy,
  onSave,
}: {
  day: WeekdayKey;
  slots: TimeSlot[];
  dirty: boolean;
  saving: boolean;
  onChangeSlots: (slots: TimeSlot[]) => void;
  onCopy?: () => void;
  onSave: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SlotDraft>(() => createEmptySlotDraft());
  const [formWarning, setFormWarning] = useState<string | null>(null);
  const warningTimerRef = useRef<number | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const formOpen = adding || editingId !== null;

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!formOpen) {
      return;
    }
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [formOpen, editingId, adding]);

  function showFormWarning(message: string) {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    setFormWarning(message);
    warningTimerRef.current = window.setTimeout(() => {
      setFormWarning(null);
      warningTimerRef.current = null;
    }, SLOT_ADD_WARNING_MS);
  }

  function parseDraftNumbers():
    | { ok: true; intervalMinutes: number; maxReservations: number }
    | { ok: false } {
    const intervalMinutes = Number(draft.intervalMinutes);
    const maxReservations = Number(draft.maxReservations);
    if (!Number.isFinite(intervalMinutes) || intervalMinutes < 1) {
      showFormWarning("예약시간간격을 확인해 주세요.");
      return { ok: false };
    }
    if (!Number.isFinite(maxReservations) || maxReservations < 1) {
      showFormWarning("구간 예약허용횟수를 확인해 주세요.");
      return { ok: false };
    }
    return {
      ok: true,
      intervalMinutes: Math.floor(intervalMinutes),
      maxReservations: Math.floor(maxReservations),
    };
  }

  function openAddForm() {
    setFormWarning(null);
    setEditingId(null);
    setDraft(createEmptySlotDraft());
    setAdding(true);
  }

  function openEditForm(slot: TimeSlot) {
    setFormWarning(null);
    setAdding(false);
    setDraft(slotToDraft(slot));
    setEditingId(slot.id);
  }

  function cancelForm() {
    setFormWarning(null);
    setAdding(false);
    setEditingId(null);
  }

  function confirmAdd() {
    if (isTimeRangeEndBeforeStart(draft.start, draft.end)) {
      setDraft((current) => ({
        ...current,
        end: addOneHourToTimeString(current.start),
      }));
      showFormWarning("시간 설정이 잘못되었습니다.");
      return;
    }

    const parsed = parseDraftNumbers();
    if (!parsed.ok) {
      return;
    }

    const candidate: TimeSlot = {
      id: draft.id,
      start: draft.start,
      end: draft.end,
      intervalMinutes: parsed.intervalMinutes,
      maxReservations: parsed.maxReservations,
      extraBufferDays: 0,
    };
    if (timeSlotOverlapsAny(candidate, slots)) {
      setDraft(createEmptySlotDraft());
      showFormWarning("중복된 시간대입니다.");
      return;
    }

    setFormWarning(null);
    onChangeSlots([...slots, candidate]);
    setAdding(false);
  }

  function confirmEdit() {
    if (!editingId) {
      return;
    }
    const existing = slots.find((slot) => slot.id === editingId);
    if (!existing) {
      cancelForm();
      return;
    }
    const parsed = parseDraftNumbers();
    if (!parsed.ok) {
      return;
    }
    // Start/end stay locked; only interval and max change.
    const next: TimeSlot = {
      ...existing,
      intervalMinutes: parsed.intervalMinutes,
      maxReservations: parsed.maxReservations,
      extraBufferDays: 0,
    };
    setFormWarning(null);
    onChangeSlots(
      slots.map((slot) => (slot.id === editingId ? next : slot)),
    );
    setEditingId(null);
  }

  function removeSlot(slotId: string) {
    if (editingId === slotId) {
      cancelForm();
    }
    onChangeSlots(slots.filter((slot) => slot.id !== slotId));
  }

  return (
    <section className="rounded-2xl border border-rsvd-border bg-rsvd-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 className="text-sm font-medium text-rsvd-text">
            {WEEKDAY_LABELS[day]}
          </h2>
          {onCopy ? (
            <>
              <IconCopyArrow className="h-3.5 w-3.5 shrink-0 translate-x-[7px] text-rsvd-text-muted" />
              <button
                type="button"
                aria-label="이전 요일 복사"
                onClick={onCopy}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rsvd-text-muted hover:bg-rsvd-bg hover:text-rsvd-text"
              >
                <IconCopy />
              </button>
            </>
          ) : null}
        </div>
        <button
          type="button"
          onClick={openAddForm}
          disabled={formOpen}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-sm text-rsvd-text transition hover:bg-rsvd-bg disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          <IconPlus className="h-3.5 w-3.5" />
          시간대 추가
        </button>
      </div>

      <div className="mt-3 space-y-2">
        {slots.length === 0 && !adding ? (
          <p className="rounded-xl bg-rsvd-bg px-3 py-3 text-sm text-rsvd-text-muted">
            등록된 시간대가 없습니다.
          </p>
        ) : (
          slots.map((slot) =>
            editingId === slot.id ? (
              <SlotEditorForm
                key={slot.id}
                formRef={formRef}
                draft={draft}
                setDraft={setDraft}
                warning={formWarning}
                lockTimes
                confirmLabel="적용"
                onCancel={cancelForm}
                onConfirm={confirmEdit}
              />
            ) : (
              <div
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rsvd-border bg-rsvd-surface px-3 py-2.5"
              >
                <p className="text-sm text-rsvd-text">
                  {formatSlotSummary(slot)}
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={formOpen}
                    onClick={() => openEditForm(slot)}
                    className="text-sm font-medium text-rsvd-text transition hover:text-rsvd-brand disabled:text-rsvd-disabled-text"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    disabled={formOpen && editingId !== slot.id}
                    onClick={() => removeSlot(slot.id)}
                    className="text-sm font-medium text-rsvd-danger disabled:text-rsvd-disabled-text"
                  >
                    삭제
                  </button>
                </div>
              </div>
            ),
          )
        )}

        {adding ? (
          <SlotEditorForm
            formRef={formRef}
            draft={draft}
            setDraft={setDraft}
            warning={formWarning}
            lockTimes={false}
            confirmLabel="추가"
            onCancel={cancelForm}
            onConfirm={confirmAdd}
          />
        ) : null}
      </div>

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          disabled={!dirty || saving || formOpen}
          aria-busy={saving}
          onClick={onSave}
          className={`inline-flex h-9 items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
            saving
              ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
              : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
          }`}
        >
          {saving ? <ButtonSpinner /> : "저장"}
        </button>
      </div>
    </section>
  );
}

function SlotEditorForm({
  formRef,
  draft,
  setDraft,
  warning,
  lockTimes,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  formRef: RefObject<HTMLDivElement | null>;
  draft: SlotDraft;
  setDraft: Dispatch<SetStateAction<SlotDraft>>;
  warning: string | null;
  lockTimes: boolean;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      ref={formRef}
      className="scroll-mt-3 rounded-xl border border-rsvd-border bg-rsvd-bg p-3"
    >
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm text-rsvd-text">시작시간</span>
          <span className="auth-combo">
            <input
              type="time"
              value={draft.start}
              disabled={lockTimes}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  start: event.target.value,
                }))
              }
              className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            />
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-rsvd-text">끝시간</span>
          <span className="auth-combo">
            <input
              type="time"
              value={draft.end}
              disabled={lockTimes}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  end: event.target.value,
                }))
              }
              className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            />
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-rsvd-text">
            예약시간간격 (분)
          </span>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={draft.intervalMinutes}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                intervalMinutes: event.target.value,
              }))
            }
            className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-rsvd-text">
            구간 예약허용횟수
          </span>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={draft.maxReservations}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                maxReservations: event.target.value,
              }))
            }
            className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {warning ? (
          <p className="mr-auto text-sm text-rsvd-danger" role="alert">
            {warning}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-4 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={!draft.start || !draft.end}
          className="inline-flex h-9 items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
