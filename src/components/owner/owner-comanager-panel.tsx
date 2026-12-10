"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { UserAvatar } from "@/components/auth/user-avatar";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import { normalizeEmail } from "@/domain/auth";
import {
  STORE_STAFF_CONFIRM_INVITE_LABEL,
  STORE_STAFF_NOT_FOUND_MESSAGE,
  STORE_STAFF_OWNER_SECTION_TITLE,
  STORE_STAFF_ROLE_SUPERVISOR_LABEL,
  STORE_STAFF_SEARCH_PLACEHOLDER,
  STORE_STAFF_SELECT_UNAVAILABLE_LABEL,
  STORE_STAFF_STATUS_ACTIVE_LABEL,
  STORE_STAFF_STATUS_PENDING_LABEL,
  normalizeStoreStaffRole,
  sortOwnerStoreStaffList,
  storeStaffCancelConfirmMessage,
  storeStaffDemoteConfirmMessage,
  storeStaffPromoteConfirmMessage,
  storeStaffReleaseConfirmMessage,
  type StoreStaffRole,
} from "@/domain/store-staff";
import type { StoreStaffListItem } from "@/lib/store-staff";

type SearchHit = {
  email: string;
  nickname: string;
  avatarUrl: string;
  unavailable: boolean;
};

export function OwnerComanagerPanel() {
  const searchParams = useSearchParams();
  const spaceId = (searchParams.get("spaceId") ?? "").trim();
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<StoreStaffListItem[]>([]);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState<SearchHit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<StoreStaffListItem | null>(
    null,
  );
  const [cancelling, setCancelling] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState<StoreStaffListItem | null>(
    null,
  );
  const [releasing, setReleasing] = useState(false);
  const [roleTarget, setRoleTarget] = useState<StoreStaffListItem | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  useEffect(() => {
    if (!spaceId) {
      setLoading(false);
      setError("매장을 선택해 주세요.");
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/owner/staff?spaceId=${encodeURIComponent(spaceId)}`,
          { credentials: "same-origin" },
        );
        const data = (await response.json()) as {
          ok: boolean;
          staff?: StoreStaffListItem[];
          error?: string;
        };
        if (cancelled) {
          return;
        }
        if (!response.ok || !data.ok) {
          setError(data.error ?? "불러오지 못했습니다.");
          setLoading(false);
          return;
        }
        setStaff(data.staff ?? []);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError("네트워크 오류가 발생했습니다.");
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [spaceId]);

  async function handleSearch() {
    setError(null);
    setHit(null);
    const email = normalizeEmail(query);
    if (!email || !spaceId) {
      setError(STORE_STAFF_NOT_FOUND_MESSAGE);
      return;
    }
    setSearching(true);
    try {
      const response = await fetch("/api/owner/staff/search", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spaceId, email }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        user?: SearchHit;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.user) {
        setError(data.error ?? STORE_STAFF_NOT_FOUND_MESSAGE);
        setSearching(false);
        return;
      }
      setHit(data.user);
      setSearching(false);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setSearching(false);
    }
  }

  async function handleInvite() {
    if (!hit || hit.unavailable || !spaceId) {
      return;
    }
    setInviting(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/staff", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spaceId, staffEmail: hit.email }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        membership?: StoreStaffListItem;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.membership) {
        setError(data.error ?? "초대에 실패했습니다.");
        setInviting(false);
        return;
      }
      setStaff((current) => [data.membership!, ...current]);
      setHit(null);
      setInviting(false);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setInviting(false);
    }
  }

  async function handleRelease() {
    if (!releaseTarget || releasing) {
      return;
    }
    setReleasing(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/staff/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ membershipId: releaseTarget.id }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "스태프 역할 해제에 실패했습니다.");
      } else {
        setStaff((current) =>
          current.filter((row) => row.id !== releaseTarget.id),
        );
        setReleaseTarget(null);
      }
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setReleasing(false);
    }
  }

  async function handleRoleChange() {
    if (!roleTarget || updatingRole) {
      return;
    }
    const nextRole: StoreStaffRole =
      normalizeStoreStaffRole(roleTarget.role) === "supervisor"
        ? "staff"
        : "supervisor";
    setUpdatingRole(true);
    setError(null);
    try {
      const response = await fetch("/api/owner/staff/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ membershipId: roleTarget.id, role: nextRole }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "스태프 역할 변경에 실패했습니다.");
      } else {
        setStaff((current) =>
          current.map((row) =>
            row.id === roleTarget.id
              ? {
                  ...row,
                  role: nextRole === "supervisor" ? "supervisor" : undefined,
                }
              : row,
          ),
        );
        setRoleTarget(null);
      }
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setUpdatingRole(false);
    }
  }

  async function handleCancel() {
    if (!cancelTarget) {
      return;
    }
    setCancelling(true);
    try {
      const response = await fetch("/api/owner/staff/cancel", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId: cancelTarget.id }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "취소에 실패했습니다.");
        setCancelling(false);
        setCancelTarget(null);
        return;
      }
      setStaff((current) =>
        current.filter((row) => row.id !== cancelTarget.id),
      );
      setCancelling(false);
      setCancelTarget(null);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setCancelling(false);
      setCancelTarget(null);
    }
  }

  if (loading) {
    return <ChromeBodyLoadingMessage className="px-0 py-0" />;
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          type="email"
          autoComplete="off"
          placeholder={STORE_STAFF_SEARCH_PLACEHOLDER}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setError(null);
          }}
          onFocus={() => {
            // Refocusing the field dismisses the candidate row; staff list stays.
            setHit(null);
            setError(null);
          }}
          className="auth-input min-w-0 flex-1 rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text"
        />
        <button
          type="button"
          disabled={searching || !query.trim()}
          aria-busy={searching}
          onClick={() => {
            void handleSearch();
          }}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
        >
          {searching ? <ButtonSpinner /> : "검색"}
        </button>
      </div>

      {error ? (
        <p className="mt-3 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      {hit ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface px-3 py-3">
          <UserAvatar
            user={{
              email: hit.email,
              avatarUrl: hit.avatarUrl || null,
              role: "member",
              ownerVerified: false,
            }}
            sizeClassName="h-11 w-11"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-rsvd-text">
              {hit.nickname}
            </p>
            <p className="truncate text-xs text-rsvd-text-muted">{hit.email}</p>
          </div>
          {hit.unavailable ? (
            <span className="shrink-0 text-xs font-medium text-rsvd-text-muted">
              {STORE_STAFF_SELECT_UNAVAILABLE_LABEL}
            </span>
          ) : (
            <button
              type="button"
              disabled={inviting}
              aria-busy={inviting}
              onClick={() => {
                void handleInvite();
              }}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-rsvd-brand px-3 text-xs font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
            >
              {inviting ? <ButtonSpinner /> : STORE_STAFF_CONFIRM_INVITE_LABEL}
            </button>
          )}
        </div>
      ) : null}

      {staff.length > 0 ? (
        <div className="mt-8">
          <hr className="border-0 border-t border-rsvd-border" />
          <h3 className="mt-4 text-sm font-medium text-rsvd-text">
            {STORE_STAFF_OWNER_SECTION_TITLE}
          </h3>
          <ul className="mt-3 space-y-2">
            {sortOwnerStoreStaffList(staff).map((row) => {
              const isSupervisor =
                row.status === "active" &&
                normalizeStoreStaffRole(row.role) === "supervisor";
              return (
                <li
                  key={row.id}
                  className="flex items-center gap-3 rounded-2xl border border-rsvd-border bg-rsvd-surface px-3 py-3"
                >
                  <UserAvatar
                    user={{
                      email: row.staffEmail,
                      avatarUrl: row.avatarUrl || null,
                      role: "member",
                      ownerVerified: false,
                      hasActiveStaffDesk: row.status === "active",
                    }}
                    sizeClassName="h-10 w-10"
                  />
                  <div className="min-w-0 flex-1">
                    {row.status === "active" ? (
                      <button
                        type="button"
                        onClick={() => setRoleTarget(row)}
                        className="block max-w-full truncate text-left text-sm font-medium text-rsvd-text transition hover:text-rsvd-brand"
                      >
                        {row.nickname}
                      </button>
                    ) : (
                      <p className="truncate text-sm font-medium text-rsvd-text">
                        {row.nickname}
                      </p>
                    )}
                    <p className="truncate text-xs text-rsvd-text-muted">
                      {row.staffEmail}
                    </p>
                  </div>
                  {row.status === "pending" ? (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(row)}
                      className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-text transition hover:bg-rsvd-bg"
                    >
                      {STORE_STAFF_STATUS_PENDING_LABEL}
                    </button>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-9 shrink-0 cursor-default items-center justify-center rounded-full bg-rsvd-disabled-bg px-3 text-xs font-medium text-rsvd-disabled-text"
                      >
                        {isSupervisor
                          ? STORE_STAFF_ROLE_SUPERVISOR_LABEL
                          : STORE_STAFF_STATUS_ACTIVE_LABEL}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReleaseTarget(row)}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-danger transition hover:bg-rsvd-bg"
                      >
                        삭제
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {roleTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p className="text-center text-sm text-rsvd-text">
              {normalizeStoreStaffRole(roleTarget.role) === "supervisor"
                ? storeStaffDemoteConfirmMessage(
                    roleTarget.nickname || roleTarget.staffEmail,
                  )
                : storeStaffPromoteConfirmMessage(
                    roleTarget.nickname || roleTarget.staffEmail,
                  )}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={updatingRole}
                onClick={() => setRoleTarget(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={updatingRole}
                aria-busy={updatingRole}
                onClick={() => {
                  void handleRoleChange();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
              >
                {updatingRole ? (
                  <ButtonSpinner />
                ) : normalizeStoreStaffRole(roleTarget.role) === "supervisor" ? (
                  "해제"
                ) : (
                  "지정"
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {releaseTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p className="text-center text-sm text-rsvd-text">
              {storeStaffReleaseConfirmMessage(
                releaseTarget.nickname || releaseTarget.staffEmail,
                releaseTarget.role,
              )}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={releasing}
                onClick={() => setReleaseTarget(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={releasing}
                aria-busy={releasing}
                onClick={() => {
                  void handleRelease();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-danger text-sm font-medium text-rsvd-on-brand"
              >
                해제
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {cancelTarget ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p className="text-center text-sm text-rsvd-text">
              {storeStaffCancelConfirmMessage(
                cancelTarget.nickname || cancelTarget.staffEmail,
              )}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={cancelling}
                aria-busy={cancelling}
                onClick={() => {
                  void handleCancel();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand"
              >
                {cancelling ? <ButtonSpinner /> : "확인"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
