"use client";

import {
  formatCandidateAppliedAt,
  type AdminSpaceCandidate,
  type SpaceCandidateRequestEntry,
} from "@/domain/admin-space-candidate";

type AdminSpaceCandidateRequestsModalProps = {
  candidate: AdminSpaceCandidate;
  onClose: () => void;
};

export function AdminSpaceCandidateRequestsModal({
  candidate,
  onClose,
}: AdminSpaceCandidateRequestsModalProps) {
  const history: SpaceCandidateRequestEntry[] = Array.isArray(
    candidate.requestHistory,
  )
    ? candidate.requestHistory
    : [];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-rsvd-text/40 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-candidate-requests-title"
    >
      <div className="flex max-h-[min(32rem,90dvh)] w-full max-w-md flex-col rounded-3xl border border-rsvd-border bg-rsvd-surface p-5 shadow-sm">
        <h2
          id="admin-candidate-requests-title"
          className="text-base font-medium text-rsvd-text"
        >
          요청자 목록
        </h2>
        <p className="mt-1 text-sm text-rsvd-text-muted">
          {candidate.channel} · {candidate.handle}
        </p>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto rounded-2xl border border-rsvd-border">
          {history.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-rsvd-text-muted">
              기록된 요청자가 없습니다.
            </p>
          ) : (
            <ul className="divide-y divide-rsvd-border">
              {history.map((entry, index) => (
                <li
                  key={`${entry.email}-${entry.requestedAt}-${index}`}
                  className="flex flex-col gap-0.5 px-4 py-3"
                >
                  <span className="text-sm font-medium break-all text-rsvd-text">
                    {entry.email}
                  </span>
                  <span className="text-xs text-rsvd-text-muted">
                    요청일자 {formatCandidateAppliedAt(entry.requestedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-4 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
