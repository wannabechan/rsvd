"use client";

import { useEffect, useMemo, useState } from "react";
import { IconEdit } from "@/components/admin/admin-icons";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  filterAdminUsers,
  formatJoinedAt,
  OWNER_DEMOTION_EMAIL_MISMATCH_MESSAGE,
  OWNER_DEMOTION_TARGET_GRADES,
  ownerDemotionConfirmMessage,
  sortAdminUsers,
  type AdminUser,
  type AdminUserSortDir,
  type AdminUserSortKey,
  type OwnerDemotionTargetGrade,
} from "@/domain/admin-user";
import { normalizeEmail } from "@/domain/auth";

type AdminUsersTableProps = {
  users: AdminUser[];
};

const COLUMNS: { key: AdminUserSortKey; label: string }[] = [
  { key: "email", label: "이메일" },
  { key: "joinedAt", label: "가입일" },
  { key: "nickname", label: "닉네임" },
  { key: "phone", label: "연락처" },
  { key: "grade", label: "등급" },
];

type DemoteDialog =
  | { step: "confirm"; user: AdminUser; grade: OwnerDemotionTargetGrade }
  | { step: "verify"; user: AdminUser; grade: OwnerDemotionTargetGrade }
  | null;

export function AdminUsersTable({ users: initialUsers }: AdminUsersTableProps) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<AdminUserSortKey>("grade");
  const [sortDir, setSortDir] = useState<AdminUserSortDir>("desc");
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [draftGrade, setDraftGrade] = useState<OwnerDemotionTargetGrade>("user3");
  const [blockedByEmail, setBlockedByEmail] = useState<Record<string, boolean>>(
    {},
  );
  const [dialog, setDialog] = useState<DemoteDialog>(null);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  const ownerEmails = useMemo(
    () =>
      users
        .filter((user) => user.grade === "owner")
        .map((user) => normalizeEmail(user.email)),
    [users],
  );

  useEffect(() => {
    let cancelled = false;
    async function loadStatuses() {
      const entries = await Promise.all(
        ownerEmails.map(async (email) => {
          try {
            const response = await fetch(
              `/api/admin/users/demotion-status?email=${encodeURIComponent(email)}`,
              { credentials: "same-origin", cache: "no-store" },
            );
            const data = (await response.json()) as {
              ok?: boolean;
              status?: { blocked?: boolean };
            };
            return [
              email,
              Boolean(response.ok && data.ok && data.status?.blocked),
            ] as const;
          } catch {
            return [email, false] as const;
          }
        }),
      );
      if (cancelled) {
        return;
      }
      setBlockedByEmail(Object.fromEntries(entries));
    }
    if (ownerEmails.length > 0) {
      void loadStatuses();
    } else {
      setBlockedByEmail({});
    }
    return () => {
      cancelled = true;
    };
  }, [ownerEmails]);

  const visibleUsers = sortAdminUsers(
    filterAdminUsers(users, query),
    sortKey,
    sortDir,
  );

  function toggleSort(key: AdminUserSortKey) {
    if (sortKey === key) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("asc");
  }

  function openEditor(user: AdminUser) {
    const email = normalizeEmail(user.email);
    if (blockedByEmail[email]) {
      return;
    }
    setFormError(null);
    setEditingEmail(email);
    setDraftGrade("user3");
  }

  function closeEditor() {
    setEditingEmail(null);
    setFormError(null);
  }

  function requestDemote(user: AdminUser) {
    setFormError(null);
    setDialog({ step: "confirm", user, grade: draftGrade });
  }

  function closeDialog() {
    if (saving) {
      return;
    }
    setDialog(null);
    setConfirmEmail("");
    setEmailError(null);
  }

  async function saveDemotion() {
    if (!dialog || dialog.step !== "verify") {
      return;
    }
    const typed = normalizeEmail(confirmEmail);
    const expected = normalizeEmail(dialog.user.email);
    if (typed !== expected) {
      setEmailError(OWNER_DEMOTION_EMAIL_MISMATCH_MESSAGE);
      return;
    }
    setEmailError(null);
    setSaving(true);
    try {
      const response = await fetch("/api/admin/users/demote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: expected,
          grade: dialog.grade,
          confirmEmail: typed,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        grade?: OwnerDemotionTargetGrade;
      };
      if (!response.ok || !data.ok) {
        setEmailError(data.error ?? "등급 수정에 실패했습니다.");
        setSaving(false);
        return;
      }
      setUsers((current) =>
        current.map((row) =>
          normalizeEmail(row.email) === expected
            ? { ...row, grade: data.grade ?? dialog.grade }
            : row,
        ),
      );
      setBlockedByEmail((current) => {
        const next = { ...current };
        delete next[expected];
        return next;
      });
      setDialog(null);
      setConfirmEmail("");
      setEditingEmail(null);
      setSaving(false);
    } catch {
      setEmailError("네트워크 오류가 발생했습니다.");
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="sr-only">사용자 검색</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="이메일, 닉네임, 연락처, 등급 검색"
          className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
        />
      </label>

      {formError ? (
        <p className="text-sm text-rsvd-danger" role="alert">
          {formError}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-rsvd-border bg-rsvd-surface">
        <table className="w-full table-fixed text-left text-xs md:min-w-full md:table-auto md:text-sm">
          <colgroup className="md:hidden">
            <col className="w-[18%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-[18%]" />
            <col className="w-[16%]" />
          </colgroup>
          <thead className="border-b border-rsvd-border text-xs text-rsvd-text-muted">
            <tr>
              {COLUMNS.map((column) => {
                const active = sortKey === column.key;
                return (
                  <th
                    key={column.key}
                    className="px-2 py-2.5 md:px-4 md:py-3 font-medium"
                  >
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
              <th className="px-2 py-2.5 md:px-4 md:py-3 font-medium">수정</th>
            </tr>
          </thead>
          <tbody>
            {visibleUsers.length === 0 ? (
              <tr>
                <td
                  colSpan={COLUMNS.length + 1}
                  className="px-4 py-10 text-center text-sm text-rsvd-text-muted"
                >
                  검색 결과가 없습니다.
                </td>
              </tr>
            ) : (
              visibleUsers.map((user) => {
                const email = normalizeEmail(user.email);
                const isOwner = user.grade === "owner";
                const blocked = Boolean(blockedByEmail[email]);
                const editing = editingEmail === email;
                return (
                  <tr
                    key={user.id}
                    className="border-b border-rsvd-border last:border-b-0"
                  >
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5 text-rsvd-text">
                      <span className="line-clamp-2 [overflow-wrap:anywhere] md:line-clamp-none">
                        {user.email}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5 text-rsvd-text-muted">
                      <span className="line-clamp-2 [overflow-wrap:anywhere] md:line-clamp-none">
                        {formatJoinedAt(user.joinedAt)}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5 text-rsvd-text">
                      <span className="line-clamp-2 md:line-clamp-none">
                        {user.nickname}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5 text-rsvd-text-muted">
                      <span className="line-clamp-2 [overflow-wrap:anywhere] md:line-clamp-none">
                        {user.phone}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5 font-medium text-rsvd-brand">
                      {editing ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <select
                            value={draftGrade}
                            onChange={(event) =>
                              setDraftGrade(
                                event.target.value as OwnerDemotionTargetGrade,
                              )
                            }
                            className="auth-input min-h-10 rounded-lg border border-rsvd-border bg-rsvd-surface px-2 py-1.5 text-sm text-rsvd-text"
                            aria-label="변경할 등급"
                          >
                            {OWNER_DEMOTION_TARGET_GRADES.map((grade) => (
                              <option key={grade} value={grade}>
                                {grade}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => requestDemote(user)}
                              className="inline-flex h-9 items-center justify-center rounded-full bg-rsvd-brand px-3 text-xs font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={closeEditor}
                              className="inline-flex h-9 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-xs font-medium text-rsvd-text transition hover:bg-rsvd-bg"
                            >
                              취소
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="line-clamp-2 md:line-clamp-none">
                          {user.grade}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 align-middle md:px-4 md:py-3.5">
                      {isOwner ? (
                        <button
                          type="button"
                          disabled={blocked || editing}
                          aria-label={`${user.email} 등급 수정`}
                          title={
                            blocked
                              ? "진행 중인 예약이 있어 수정할 수 없습니다."
                              : "등급 수정"
                          }
                          onClick={() => openEditor(user)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rsvd-text-muted transition hover:bg-rsvd-bg hover:text-rsvd-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-rsvd-text-muted"
                        >
                          <IconEdit />
                        </button>
                      ) : (
                        <span className="text-rsvd-border">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {dialog?.step === "confirm" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-demote-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="owner-demote-confirm-title"
              className="text-center text-sm font-medium text-rsvd-text [overflow-wrap:anywhere]"
            >
              {ownerDemotionConfirmMessage({
                email: dialog.user.email,
                fromGrade: dialog.user.grade,
                toGrade: dialog.grade,
              })}
            </p>
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setConfirmEmail("");
                  setEmailError(null);
                  setDialog({
                    step: "verify",
                    user: dialog.user,
                    grade: dialog.grade,
                  });
                }}
                className="inline-flex h-11 min-w-[7rem] items-center justify-center rounded-full bg-rsvd-brand px-4 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong"
              >
                확인
              </button>
            </div>
            <button
              type="button"
              onClick={closeDialog}
              className="mt-3 w-full text-center text-xs text-rsvd-text-muted transition hover:text-rsvd-text"
            >
              닫기
            </button>
          </div>
        </div>
      ) : null}

      {dialog?.step === "verify" ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-demote-verify-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="owner-demote-verify-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              최종 확인을 위해 해당 사용자 이메일을 입력하세요.
            </p>
            <label className="mt-4 block">
              <span className="sr-only">사용자 이메일</span>
              <input
                type="email"
                autoComplete="off"
                value={confirmEmail}
                onChange={(event) => {
                  setConfirmEmail(event.target.value);
                  setEmailError(null);
                }}
                placeholder={dialog.user.email}
                className="auth-input w-full rounded-xl border border-rsvd-border bg-rsvd-surface px-3.5 py-2.5 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
              />
            </label>
            {emailError ? (
              <p className="mt-2 text-center text-xs text-rsvd-danger" role="alert">
                {emailError}
              </p>
            ) : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={closeDialog}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={saving || !confirmEmail.trim()}
                aria-busy={saving}
                onClick={() => {
                  void saveDemotion();
                }}
                className={`inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong ${
                  saving
                    ? "disabled:bg-rsvd-brand disabled:text-rsvd-on-brand disabled:hover:bg-rsvd-brand"
                    : "disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
                }`}
              >
                {saving ? <ButtonSpinner /> : "저장"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
