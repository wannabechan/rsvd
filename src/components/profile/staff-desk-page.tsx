"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { useEndChromeBodyNavWhen } from "@/components/layout/chrome-body-nav-context";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import { ADMIN_RESERVATION_BUTTON_LABEL } from "@/domain/admin-reservation-register";
import {
  STORE_STAFF_DESK_TITLE,
  STORE_STAFF_ROLE_SUPERVISOR_LABEL,
  STORE_STAFF_STATUS_ACTIVE_LABEL,
  STORE_STAFF_STATUS_PENDING_LABEL,
  normalizeStoreStaffRole,
  storeStaffAcceptConfirmMessage,
  storeStaffDeskInviterLine,
  storeStaffDeskSpaceLine,
} from "@/domain/store-staff";
import type { StoreStaffListItem } from "@/lib/store-staff";
import { routes } from "@/lib/routes";

const AdminReservationRegisterModal = dynamic(
  () =>
    import("@/components/owner/admin-reservation-register-modal").then(
      (m) => m.AdminReservationRegisterModal,
    ),
  { ssr: false },
);

export function StaffDeskPage() {
  const router = useRouter();
  const { user, isReady, isLoggedIn, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<StoreStaffListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modalRow, setModalRow] = useState<StoreStaffListItem | null>(null);
  const [pending, setPending] = useState<"accept" | "reject" | null>(null);
  const [adminReservationSpace, setAdminReservationSpace] = useState<{
    id: string;
    name: string;
  } | null>(null);
  useEndChromeBodyNavWhen(Boolean(isReady && isLoggedIn && !loading));

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!isLoggedIn) {
      router.replace(routes.login);
    }
  }, [isReady, isLoggedIn, router]);

  useEffect(() => {
    if (!isReady || !isLoggedIn) {
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/staff/memberships", {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok: boolean;
          memberships?: StoreStaffListItem[];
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
        const next = data.memberships ?? [];
        setRows(next);
        setLoading(false);
        if (next.length === 0) {
          // Clear stale hasStaffDesk, then leave the desk. Do not depend on
          // refreshProfile in this effect — its identity changes after setUser.
          void refreshProfile().finally(() => {
            if (!cancelled) {
              router.replace(routes.profileCalendar);
            }
          });
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshProfile identity tracks user
  }, [isReady, isLoggedIn, router]);

  async function handleAccept() {
    if (!modalRow) {
      return;
    }
    setPending("accept");
    try {
      const response = await fetch("/api/staff/accept", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId: modalRow.id }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "승인에 실패했습니다.");
        setPending(null);
        setModalRow(null);
        return;
      }
      setRows((current) =>
        current.map((row) =>
          row.id === modalRow.id
            ? { ...row, status: "active", acceptedAt: new Date().toISOString() }
            : row,
        ),
      );
      await refreshProfile();
      setPending(null);
      setModalRow(null);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setPending(null);
      setModalRow(null);
    }
  }

  async function handleReject() {
    if (!modalRow) {
      return;
    }
    setPending("reject");
    try {
      const response = await fetch("/api/staff/reject", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId: modalRow.id }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "거절에 실패했습니다.");
        setPending(null);
        setModalRow(null);
        return;
      }
      const next = rows.filter((row) => row.id !== modalRow.id);
      setRows(next);
      await refreshProfile();
      setPending(null);
      setModalRow(null);
      if (next.length === 0) {
        router.replace(routes.profileCalendar);
      }
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setPending(null);
      setModalRow(null);
    }
  }

  if (!isReady || !isLoggedIn || loading) {
    return (
      <div className="bg-rsvd-surface px-4 pt-4 pb-6">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  // Avoid flash while redirecting away with an empty desk.
  if (!user?.hasStaffDesk && rows.length === 0) {
    return (
      <div className="bg-rsvd-surface px-4 pt-4 pb-6">
        <ChromeBodyLoadingMessage />
      </div>
    );
  }

  return (
    <div className="bg-rsvd-surface px-4 pt-4 pb-6">
      <h2 className="mt-[3px] text-sm font-medium text-rsvd-text">
        {STORE_STAFF_DESK_TITLE}
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />

      {error ? (
        <p className="mb-3 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.id}
            className="rounded-2xl border border-rsvd-border bg-rsvd-surface px-3 py-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-rsvd-text">
                  {storeStaffDeskSpaceLine(row.spaceName)}
                </p>
                <p className="mt-1 truncate text-xs text-rsvd-text-muted">
                  {storeStaffDeskInviterLine(row.ownerEmail)}
                </p>
              </div>
              {row.status === "pending" ? (
                <button
                  type="button"
                  onClick={() => setModalRow(row)}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-text transition hover:bg-rsvd-bg"
                >
                  {STORE_STAFF_STATUS_PENDING_LABEL}
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-9 cursor-default items-center justify-center rounded-full bg-rsvd-disabled-bg px-3 text-xs font-medium text-rsvd-disabled-text"
                  >
                    {normalizeStoreStaffRole(row.role) === "supervisor"
                      ? STORE_STAFF_ROLE_SUPERVISOR_LABEL
                      : STORE_STAFF_STATUS_ACTIVE_LABEL}
                  </button>
                  {normalizeStoreStaffRole(row.role) === "supervisor" &&
                  row.spaceComplete ? (
                    <button
                      type="button"
                      aria-label={`${row.spaceName} ${ADMIN_RESERVATION_BUTTON_LABEL}`}
                      onClick={() => {
                        setAdminReservationSpace({
                          id: row.spaceId,
                          name: row.spaceName.trim() || "매장",
                        });
                      }}
                      className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-danger bg-rsvd-surface px-3 text-xs font-medium text-rsvd-danger transition hover:bg-rsvd-bg"
                    >
                      {ADMIN_RESERVATION_BUTTON_LABEL}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {adminReservationSpace ? (
        <AdminReservationRegisterModal
          open
          spaceId={adminReservationSpace.id}
          spaceName={adminReservationSpace.name}
          onClose={() => {
            setAdminReservationSpace(null);
          }}
        />
      ) : null}

      {modalRow ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p className="text-center text-sm text-rsvd-text">
              {storeStaffAcceptConfirmMessage(modalRow.spaceName)}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending !== null}
                aria-busy={pending === "reject"}
                onClick={() => {
                  void handleReject();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text"
              >
                {pending === "reject" ? <ButtonSpinner /> : "거절"}
              </button>
              <button
                type="button"
                disabled={pending !== null}
                aria-busy={pending === "accept"}
                onClick={() => {
                  void handleAccept();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand"
              >
                {pending === "accept" ? <ButtonSpinner /> : "확인"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
