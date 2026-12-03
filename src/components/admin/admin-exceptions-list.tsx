"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  IconEdit,
  IconPlus,
  IconTrash,
} from "@/components/admin/admin-icons";
import {
  formatAdminDateLabel,
  formatExceptionKind,
  type AdminSpace,
  type ExceptionDateRange,
} from "@/domain/admin-space";
import { routes } from "@/lib/routes";

type AdminExceptionsListProps = {
  space: AdminSpace;
  /** admin | owner — changes API + navigation. */
  variant?: "admin" | "owner";
};

export function AdminExceptionsList({
  space,
  variant = "admin",
}: AdminExceptionsListProps) {
  const router = useRouter();
  const isOwner = variant === "owner";
  const [exceptions, setExceptions] = useState<ExceptionDateRange[]>(
    space.exceptions,
  );
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setExceptions(space.exceptions);
  }, [space.exceptions]);

  async function confirmDelete() {
    if (!pendingDeleteId || deleting) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const url = isOwner
        ? `/api/owner/space/exceptions/${pendingDeleteId}?spaceId=${encodeURIComponent(space.id)}`
        : `/api/admin/spaces/${space.id}/exceptions/${pendingDeleteId}`;
      const response = await fetch(url, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        space?: AdminSpace;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "삭제에 실패했습니다.");
        setDeleting(false);
        return;
      }
      setExceptions(
        data.space?.exceptions ??
          exceptions.filter((item) => item.id !== pendingDeleteId),
      );
      setPendingDeleteId(null);
      setDeleting(false);
      router.refresh();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
      setDeleting(false);
    }
  }

  return (
    <div>
      {isOwner ? null : (
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-lg font-medium text-rsvd-text">
            예외 날짜{" "}
            <span className="font-normal text-rsvd-text-muted">/ {space.name}</span>
          </h1>
          <Link
            href={routes.adminSpaces}
            className="text-sm text-rsvd-text-muted transition hover:text-rsvd-brand"
          >
            ← 공간 목록
          </Link>
        </div>
      )}

      {error ? (
        <p className="mb-4 text-sm text-rsvd-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto overflow-hidden rounded-2xl border border-rsvd-border bg-rsvd-surface">
        <table className="min-w-full text-center text-sm">
          <thead className="border-b border-rsvd-border text-xs text-rsvd-text-muted">
            <tr>
              <th className="px-3 py-3 font-medium sm:px-4">시작일</th>
              <th className="px-3 py-3 font-medium sm:px-4">종료일</th>
              <th className="px-3 py-3 font-medium sm:px-4">휴무 또는 영업</th>
              <th className="px-3 py-3 font-medium sm:px-4">설정</th>
            </tr>
          </thead>
          <tbody>
            {exceptions.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-10 text-sm text-rsvd-text-muted"
                >
                  등록된 예외 날짜가 없습니다.
                </td>
              </tr>
            ) : (
              exceptions.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-rsvd-border last:border-b-0"
                >
                  <td className="px-3 py-3.5 text-rsvd-text sm:px-4">
                    {formatAdminDateLabel(item.startDate)}
                  </td>
                  <td className="px-3 py-3.5 text-rsvd-text sm:px-4">
                    {formatAdminDateLabel(item.endDate)}
                  </td>
                  <td
                    className={`px-3 py-3.5 font-medium sm:px-4 ${
                      item.kind === "closed"
                        ? "text-rsvd-danger"
                        : "text-rsvd-success"
                    }`}
                  >
                    {formatExceptionKind(item.kind)}
                  </td>
                  <td className="px-3 py-3.5 sm:px-4">
                    <div className="flex items-center justify-center gap-1.5 text-rsvd-text-muted">
                      <Link
                        href={
                          isOwner
                            ? `${routes.ownerExceptionEdit(item.id)}?spaceId=${encodeURIComponent(space.id)}`
                            : routes.adminSpaceExceptionEdit(space.id, item.id)
                        }
                        aria-label="예외 날짜 수정"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rsvd-bg hover:text-rsvd-text"
                      >
                        <IconEdit
                          className={isOwner ? "h-[1.2rem] w-[1.2rem]" : "h-4 w-4"}
                          strokeWidth={isOwner ? 1.6 * (1.4 / 1.2) : 1.6}
                        />
                      </Link>
                      <button
                        type="button"
                        aria-label="예외 날짜 삭제"
                        onClick={() => setPendingDeleteId(item.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-rsvd-bg hover:text-rsvd-danger"
                      >
                        <IconTrash
                          className={isOwner ? "h-[1.4rem] w-[1.4rem]" : "h-4 w-4"}
                          strokeWidth={1.6}
                        />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex justify-end">
        <Link
          href={
            isOwner
              ? `${routes.ownerExceptionNew}?spaceId=${encodeURIComponent(space.id)}`
              : routes.adminSpaceExceptionNew(space.id)
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-sm text-rsvd-text transition hover:bg-rsvd-bg"
        >
          <IconPlus className="h-3.5 w-3.5" />
          예외 날짜 지정
        </Link>
      </div>

      {pendingDeleteId ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exception-delete-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
            <p
              id="exception-delete-title"
              className="text-center text-sm font-medium text-rsvd-text"
            >
              삭제하시겠습니까?
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDeleteId(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg disabled:text-rsvd-disabled-text"
              >
                취소
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  void confirmDelete();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
