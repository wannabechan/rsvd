"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  IconCalendar,
  IconClock,
  IconEdit,
  IconPlus,
} from "@/components/admin/admin-icons";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  ADMIN_SPACE_PROFIT_MANAGEMENT_COLUMN_LABEL,
  ADMIN_SPACE_RSV_CLUB_COLUMN_LABEL,
  adminSpaceRegularCount,
  adminSpaceReservationCount,
  formatSpaceCreatedAt,
  formatSpacePurgeCountdownLabel,
  isOwnerDemotionDeactivated,
  openWeekdays,
  sortAdminSpaces,
  WEEKDAY_KEYS,
  WEEKDAY_SHORT,
  type AdminSpace,
  type AdminSpaceSortDir,
  type AdminSpaceSortKey,
} from "@/domain/admin-space";
import {
  collectLinkedRsvClubSpaceIds,
  filterAvailableRsvClubSpaceOptions,
  formatRsvClubSpaceConfirmEnable,
  RSV_CLUB_INTEGRATION_CONFIRM_CANCEL,
  RSV_CLUB_INTEGRATION_CONFIRM_SWITCH,
  RSV_CLUB_SPACE_CONFIRM_DISABLE,
  RSV_CLUB_SPACE_LIST_ERROR,
  RSV_CLUB_SPACE_REQUIRED_ERROR,
  RSV_CLUB_SPACE_SAVE_ERROR,
  RSV_CLUB_SPACE_SELECT_ARIA_LABEL,
  RSV_CLUB_SPACE_SELECT_PLACEHOLDER,
  type RsvClubSpaceOption,
} from "@/domain/rsvclub-integration";
import { routes } from "@/lib/routes";

const RSV_CLUB_SELECT_ARROW =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%23242A27' d='M0 0h10L5 6z'/%3E%3C/svg%3E\")";

type AdminSpaceTableProps = {
  initialSpaces: AdminSpace[];
  platformRsvClubEnabled: boolean;
};

type ActiveDialog =
  | { kind: "confirm"; space: AdminSpace; nextActive: boolean }
  | { kind: "blocked"; space: AdminSpace }
  | { kind: "rsvclub"; space: AdminSpace; nextEnabled: boolean }
  | null;

const COLUMNS: { key: AdminSpaceSortKey; label: string }[] = [
  { key: "name", label: "공간명칭" },
  { key: "createdAt", label: "생성일" },
  { key: "openDays", label: "영업요일" },
  { key: "reservationCount", label: "현재예약수" },
  { key: "regularCount", label: "단골수" },
  { key: "active", label: "활성/비활성" },
];

export function AdminSpaceTable({
  initialSpaces,
  platformRsvClubEnabled: initialPlatformRsvClubEnabled,
}: AdminSpaceTableProps) {
  const [spaces, setSpaces] = useState(initialSpaces);
  const [platformRsvClubEnabled, setPlatformRsvClubEnabled] = useState(
    initialPlatformRsvClubEnabled,
  );
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [saving, setSaving] = useState(false);
  const [profitSavingId, setProfitSavingId] = useState<string | null>(null);
  const [rsvClubSaving, setRsvClubSaving] = useState(false);
  const [rsvClubOptions, setRsvClubOptions] = useState<RsvClubSpaceOption[]>(
    [],
  );
  const [rsvClubOptionsLoading, setRsvClubOptionsLoading] = useState(false);
  const [rsvClubOptionsError, setRsvClubOptionsError] = useState<string | null>(
    null,
  );
  const [selectedRsvClubSpaceId, setSelectedRsvClubSpaceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<AdminSpaceSortKey>("createdAt");
  const [sortDir, setSortDir] = useState<AdminSpaceSortDir>("desc");

  useEffect(() => {
    setSpaces(initialSpaces);
  }, [initialSpaces]);

  useEffect(() => {
    setPlatformRsvClubEnabled(initialPlatformRsvClubEnabled);
  }, [initialPlatformRsvClubEnabled]);

  useEffect(() => {
    if (!dialog || dialog.kind !== "rsvclub" || !dialog.nextEnabled) {
      setRsvClubOptions([]);
      setRsvClubOptionsLoading(false);
      setRsvClubOptionsError(null);
      setSelectedRsvClubSpaceId("");
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setRsvClubOptions([]);
    setSelectedRsvClubSpaceId("");
    setRsvClubOptionsError(null);
    setRsvClubOptionsLoading(true);

    void (async () => {
      try {
        const response = await fetch("/api/admin/rsvclub/spaces", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          ok?: boolean;
          spaces?: RsvClubSpaceOption[];
          error?: string;
        };
        if (cancelled || controller.signal.aborted) {
          return;
        }
        if (!response.ok || !data.ok || !Array.isArray(data.spaces)) {
          setRsvClubOptionsError(data.error ?? RSV_CLUB_SPACE_LIST_ERROR);
          setRsvClubOptionsLoading(false);
          return;
        }
        setRsvClubOptions(data.spaces);
        setRsvClubOptionsLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!cancelled) {
          setRsvClubOptionsError(RSV_CLUB_SPACE_LIST_ERROR);
          setRsvClubOptionsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dialog]);

  const visibleSpaces = useMemo(
    () => sortAdminSpaces(spaces, sortKey, sortDir),
    [spaces, sortKey, sortDir],
  );

  const availableRsvClubOptions = useMemo(() => {
    if (!dialog || dialog.kind !== "rsvclub" || !dialog.nextEnabled) {
      return rsvClubOptions;
    }
    return filterAvailableRsvClubSpaceOptions(
      rsvClubOptions,
      collectLinkedRsvClubSpaceIds(spaces, dialog.space.id),
    );
  }, [dialog, rsvClubOptions, spaces]);

  const canConfirmRsvClubEnable =
    dialog?.kind === "rsvclub" &&
    dialog.nextEnabled &&
    Boolean(selectedRsvClubSpaceId) &&
    availableRsvClubOptions.some(
      (option) => option.id === selectedRsvClubSpaceId,
    ) &&
    !rsvClubOptionsLoading &&
    !rsvClubOptionsError;

  function toggleSort(key: AdminSpaceSortKey) {
    if (sortKey === key) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("asc");
  }

  function requestToggle(space: AdminSpace) {
    setError(null);
    if (isOwnerDemotionDeactivated(space)) {
      setError("강등으로 비활성화된 매장은 다시 활성화할 수 없습니다.");
      return;
    }
    const nextActive = !space.active;
    if (
      space.active &&
      !nextActive &&
      adminSpaceReservationCount(space) > 0
    ) {
      setDialog({ kind: "blocked", space });
      return;
    }
    setDialog({ kind: "confirm", space, nextActive });
  }

  function requestRsvClubToggle(space: AdminSpace) {
    if (!platformRsvClubEnabled || rsvClubSaving) {
      return;
    }
    setError(null);
    setDialog({
      kind: "rsvclub",
      space,
      nextEnabled: !Boolean(space.rsvClubIntegrationEnabled),
    });
  }

  async function toggleProfitManagement(space: AdminSpace) {
    const nextEnabled = !space.profitManagementEnabled;
    const previous = space.profitManagementEnabled;
    setError(null);
    setProfitSavingId(space.id);
    setSpaces((current) =>
      current.map((row) =>
        row.id === space.id
          ? { ...row, profitManagementEnabled: nextEnabled }
          : row,
      ),
    );
    try {
      const response = await fetch(
        `/api/admin/spaces/${space.id}/profit-management`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ profitManagementEnabled: nextEnabled }),
        },
      );
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        space?: AdminSpace;
      };
      if (!response.ok || !data.ok || !data.space) {
        setSpaces((current) =>
          current.map((row) =>
            row.id === space.id
              ? { ...row, profitManagementEnabled: previous }
              : row,
          ),
        );
        setError(data.error ?? "손익관리 상태 저장에 실패했습니다.");
        return;
      }
      setSpaces((current) =>
        current.map((row) => (row.id === data.space!.id ? data.space! : row)),
      );
    } catch {
      setSpaces((current) =>
        current.map((row) =>
          row.id === space.id
            ? { ...row, profitManagementEnabled: previous }
            : row,
        ),
      );
      setError("손익관리 상태 저장에 실패했습니다.");
    } finally {
      setProfitSavingId(null);
    }
  }

  async function confirmRsvClubToggle() {
    if (!dialog || dialog.kind !== "rsvclub" || rsvClubSaving) {
      return;
    }
    const { space, nextEnabled } = dialog;
    if (nextEnabled && !selectedRsvClubSpaceId) {
      setRsvClubOptionsError(RSV_CLUB_SPACE_REQUIRED_ERROR);
      return;
    }
    setRsvClubSaving(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/spaces/${space.id}/rsvclub-integration`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            rsvClubIntegrationEnabled: nextEnabled,
            ...(nextEnabled
              ? { rsvClubSpaceId: selectedRsvClubSpaceId }
              : {}),
          }),
        },
      );
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        space?: AdminSpace;
      };
      if (!response.ok || !data.ok || !data.space) {
        setError(data.error ?? RSV_CLUB_SPACE_SAVE_ERROR);
        setRsvClubSaving(false);
        return;
      }
      setSpaces((current) =>
        current.map((row) => (row.id === data.space!.id ? data.space! : row)),
      );
      setDialog(null);
      setRsvClubSaving(false);
    } catch {
      setError(RSV_CLUB_SPACE_SAVE_ERROR);
      setRsvClubSaving(false);
    }
  }

  async function confirmToggle() {
    if (!dialog || dialog.kind !== "confirm") {
      return;
    }
    const { space, nextActive } = dialog;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/spaces/${space.id}/active`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ active: nextActive }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        reason?: string;
        error?: string;
        space?: AdminSpace;
      };
      if (response.status === 409 || data.reason === "has-reservations") {
        setDialog({ kind: "blocked", space });
        setSaving(false);
        return;
      }
      if (data.reason === "scheduled-purge") {
        setError(
          data.error ?? "강등으로 비활성화된 매장은 다시 활성화할 수 없습니다.",
        );
        setDialog(null);
        setSaving(false);
        return;
      }
      if (!response.ok || !data.ok || !data.space) {
        setError(data.error ?? "활성 상태 저장에 실패했습니다.");
        setDialog(null);
        setSaving(false);
        return;
      }
      setSpaces((current) =>
        current.map((item) => (item.id === data.space!.id ? data.space! : item)),
      );
      setDialog(null);
      setSaving(false);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex justify-end gap-2">
        <Link
          href={routes.adminSpaceNew}
          aria-label="매장 추가"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rsvd-border bg-rsvd-surface text-rsvd-text transition hover:bg-rsvd-bg"
        >
          <IconPlus />
        </Link>
      </div>

      {error ? (
        <p className="mb-3 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-rsvd-border bg-rsvd-surface">
        <table className="min-w-full text-left text-xs md:text-sm">
          <thead className="border-b border-rsvd-border text-xs text-rsvd-text-muted">
            <tr>
              {COLUMNS.map((column) => {
                const active = sortKey === column.key;
                return (
                  <th key={column.key} className="px-2 py-2.5 md:px-4 md:py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className="inline-flex items-center gap-1 text-left transition hover:text-rsvd-text"
                      aria-label={`${column.label} ${
                        active
                          ? sortDir === "asc"
                            ? "오름차순"
                            : "내림차순"
                          : "정렬"
                      }`}
                    >
                      <span>{column.label}</span>
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="text-[0.65rem] leading-none"
                        >
                          {sortDir === "asc" ? "▲" : "▼"}
                        </span>
                      ) : null}
                    </button>
                  </th>
                );
              })}
              <th className="px-2 py-2.5 md:px-4 md:py-3 font-medium">설정</th>
              <th className="px-2 py-2.5 md:px-4 md:py-3 font-medium">
                {ADMIN_SPACE_PROFIT_MANAGEMENT_COLUMN_LABEL}
              </th>
              <th className="px-2 py-2.5 md:px-4 md:py-3 font-medium">
                {ADMIN_SPACE_RSV_CLUB_COLUMN_LABEL}
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleSpaces.map((space) => {
              const open = new Set(openWeekdays(space));
              const profitOn = Boolean(space.profitManagementEnabled);
              const rsvClubOn =
                platformRsvClubEnabled &&
                Boolean(space.rsvClubIntegrationEnabled);
              const rsvClubInteractive = platformRsvClubEnabled && !rsvClubSaving;
              return (
                <tr
                  key={space.id}
                  className="border-b border-rsvd-border last:border-b-0"
                >
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5 font-medium text-rsvd-text">
                    {space.name || "—"}
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5 whitespace-nowrap text-rsvd-text-muted">
                    {formatSpaceCreatedAt(space.createdAt)}
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5">
                    <div className="flex gap-1 md:gap-1.5 font-medium tracking-wide">
                      {WEEKDAY_KEYS.map((day) => (
                        <span
                          key={day}
                          className={
                            open.has(day)
                              ? "text-rsvd-text"
                              : "text-rsvd-border"
                          }
                        >
                          {WEEKDAY_SHORT[day]}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5 text-rsvd-text">
                    {adminSpaceReservationCount(space)}
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5 text-rsvd-text">
                    {adminSpaceRegularCount(space)}
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5">
                    {isOwnerDemotionDeactivated(space) ? (
                      <span
                        className="text-xs font-medium text-rsvd-danger whitespace-nowrap"
                        title="강등 비활성 — 재활성화 불가"
                      >
                        {formatSpacePurgeCountdownLabel(space) ??
                          "완전 삭제 예정"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={space.active}
                        aria-label={`${space.name || "매장"} 활성 여부`}
                        disabled={saving}
                        onClick={() => requestToggle(space)}
                        className={`relative h-6 w-11 rounded-full transition ${
                          space.active ? "bg-rsvd-brand" : "bg-rsvd-border"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                            space.active ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    )}
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5">
                    <div className="flex items-center gap-1.5 text-rsvd-text-muted">
                      <Link
                        href={routes.adminSpaceEdit(space.id)}
                        aria-label={`${space.name || "매장"} 매장 수정`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rsvd-bg hover:text-rsvd-text"
                      >
                        <IconEdit />
                      </Link>
                      {isOwnerDemotionDeactivated(space) ? (
                        <>
                          <span
                            role="button"
                            aria-disabled="true"
                            aria-label={`${space.name || "매장"} 영업 시간 (삭제 예정으로 비활성)`}
                            title="삭제 예정 매장은 영업시간을 수정할 수 없습니다."
                            className="inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-lg opacity-40"
                          >
                            <IconClock />
                          </span>
                          <span
                            role="button"
                            aria-disabled="true"
                            aria-label={`${space.name || "매장"} 예외 날짜 (삭제 예정으로 비활성)`}
                            title="삭제 예정 매장은 예외일을 수정할 수 없습니다."
                            className="inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-lg opacity-40"
                          >
                            <IconCalendar />
                          </span>
                        </>
                      ) : (
                        <>
                          <Link
                            href={routes.adminSpaceHours(space.id)}
                            aria-label={`${space.name || "매장"} 영업 시간`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rsvd-bg hover:text-rsvd-text"
                          >
                            <IconClock />
                          </Link>
                          <Link
                            href={routes.adminSpaceExceptions(space.id)}
                            aria-label={`${space.name || "매장"} 예외 날짜`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rsvd-bg hover:text-rsvd-text"
                          >
                            <IconCalendar />
                          </Link>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={profitOn}
                      aria-label={`${space.name || "매장"} ${ADMIN_SPACE_PROFIT_MANAGEMENT_COLUMN_LABEL}`}
                      disabled={profitSavingId === space.id}
                      onClick={() => {
                        void toggleProfitManagement(space);
                      }}
                      className={`relative h-6 w-11 rounded-full transition ${
                        profitOn ? "bg-rsvd-brand" : "bg-rsvd-border"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                          profitOn ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-2 py-2.5 md:px-4 md:py-3.5">
                    <div className="flex min-w-[8rem] items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rsvClubOn}
                        aria-label={`${space.name || "매장"} ${ADMIN_SPACE_RSV_CLUB_COLUMN_LABEL}`}
                        disabled={!rsvClubInteractive}
                        title={
                          platformRsvClubEnabled
                            ? undefined
                            : "기본설정의 RSV Club 연동을 켠 뒤 사용할 수 있습니다."
                        }
                        onClick={() => requestRsvClubToggle(space)}
                        className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${
                          rsvClubOn ? "bg-rsvd-brand" : "bg-rsvd-border"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-rsvd-surface transition ${
                            rsvClubOn ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                      {rsvClubOn && space.rsvClubSpaceName.trim() ? (
                        <span
                          className="max-w-[9rem] truncate text-[0.85em] text-rsvd-text-muted md:max-w-[12rem]"
                          title={space.rsvClubSpaceName}
                        >
                          {space.rsvClubSpaceName}
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {dialog?.kind === "confirm" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="space-active-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="space-active-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {dialog.nextActive
                ? "활성화 하시겠습니까?"
                : "비활성화 하시겠습니까?"}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDialog(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={saving}
                aria-busy={saving}
                onClick={() => {
                  void confirmToggle();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  saving
                    ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
                    : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {saving ? <ButtonSpinner /> : "확인"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {dialog?.kind === "rsvclub" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="space-rsvclub-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="space-rsvclub-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              {dialog.nextEnabled
                ? formatRsvClubSpaceConfirmEnable(dialog.space.name)
                : RSV_CLUB_SPACE_CONFIRM_DISABLE}
            </p>
            {dialog.nextEnabled ? (
              <div className="mt-4">
                <select
                  id="rsvclub-space-select"
                  value={selectedRsvClubSpaceId}
                  disabled={rsvClubOptionsLoading || rsvClubSaving}
                  onChange={(event) => {
                    setSelectedRsvClubSpaceId(event.target.value);
                    setRsvClubOptionsError(null);
                  }}
                  className="auth-input h-11 w-full appearance-none rounded-xl border border-rsvd-border bg-rsvd-surface bg-no-repeat py-0 pr-9 pl-3 text-sm text-rsvd-text disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                  style={{
                    backgroundImage: RSV_CLUB_SELECT_ARROW,
                    backgroundPosition: "right 10px center",
                    backgroundSize: "10px 6px",
                  }}
                  aria-label={RSV_CLUB_SPACE_SELECT_ARIA_LABEL}
                >
                  <option value="">
                    {rsvClubOptionsLoading
                      ? "불러오는 중…"
                      : RSV_CLUB_SPACE_SELECT_PLACEHOLDER}
                  </option>
                  {availableRsvClubOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
                {rsvClubOptionsError ? (
                  <p className="mt-2 text-xs text-rsvd-danger" role="alert">
                    {rsvClubOptionsError}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={rsvClubSaving}
                onClick={() => {
                  if (!rsvClubSaving) {
                    setDialog(null);
                  }
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                {RSV_CLUB_INTEGRATION_CONFIRM_CANCEL}
              </button>
              <button
                type="button"
                disabled={
                  rsvClubSaving ||
                  (dialog.nextEnabled && !canConfirmRsvClubEnable)
                }
                aria-busy={rsvClubSaving}
                onClick={() => {
                  void confirmRsvClubToggle();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  rsvClubSaving
                    ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
                    : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {rsvClubSaving ? (
                  <ButtonSpinner />
                ) : (
                  RSV_CLUB_INTEGRATION_CONFIRM_SWITCH
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {dialog?.kind === "blocked" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="space-active-blocked-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="space-active-blocked-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              잔여 예약이 남아있습니다.
            </p>
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setDialog(null)}
                className="inline-flex h-11 min-w-[7rem] items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
