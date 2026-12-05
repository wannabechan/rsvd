"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { fetchCandidateInviteQr } from "@/data/candidate-invite-client";
import {
  buildCandidateInviteRevealOffsets,
  CANDIDATE_INVITE_QR_FRAME_MS,
  CANDIDATE_INVITE_QR_PLACEHOLDER_SIZE,
  CANDIDATE_INVITE_QR_TTL_SECONDS,
  candidateInviteCellsToPath,
  candidateInviteMosaicCells,
  formatCandidateInviteCountdown,
} from "@/domain/candidate-invite-qr";

/** Blank margin around the modules, in module units. */
const QUIET_ZONE = 3;
/** Wait before retrying after a failed issue. */
const RETRY_DELAY_MS = 5_000;

type QrModel = {
  /** Awaiting a fresh token (first load, expiry, or retry). */
  loading: boolean;
  failed: boolean;
  size: number;
  target: Uint8Array | null;
  offsets: number[] | null;
  readyAtMs: number;
  expiresAtMs: number;
  retryAtMs: number;
};

type QrView = {
  size: number;
  path: string;
  remainingMs: number;
  failed: boolean;
};

const INITIAL_MODEL: QrModel = {
  loading: true,
  failed: false,
  size: CANDIDATE_INVITE_QR_PLACEHOLDER_SIZE,
  target: null,
  offsets: null,
  readyAtMs: 0,
  expiresAtMs: 0,
  retryAtMs: 0,
};

const INITIAL_VIEW: QrView = {
  size: CANDIDATE_INVITE_QR_PLACEHOLDER_SIZE,
  path: "",
  remainingMs: CANDIDATE_INVITE_QR_TTL_SECONDS * 1000,
  failed: false,
};

type CandidateInviteQrProps = {
  /** Fired once when the live QR countdown reaches zero. */
  onExpired?: () => void;
};

/**
 * Random QR the store owner scans. Shows a cell mosaic while the code is being
 * issued, settles into the real code, counts down 2:00, then notifies expiry.
 */
export function CandidateInviteQr({ onExpired }: CandidateInviteQrProps) {
  const modelRef = useRef<QrModel>(INITIAL_MODEL);
  const issuingRef = useRef(false);
  const aliveRef = useRef(true);
  const expiredNotifiedRef = useRef(false);
  const onExpiredRef = useRef(onExpired);
  const [view, setView] = useState<QrView>(INITIAL_VIEW);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    aliveRef.current = true;
    expiredNotifiedRef.current = false;

    async function issue() {
      if (issuingRef.current) {
        return;
      }
      issuingRef.current = true;
      modelRef.current = {
        ...modelRef.current,
        loading: true,
        failed: false,
        target: null,
        offsets: null,
      };
      try {
        const result = await fetchCandidateInviteQr();
        if (!aliveRef.current) {
          return;
        }
        if (!result.ok) {
          modelRef.current = {
            ...modelRef.current,
            failed: true,
            retryAtMs: Date.now() + RETRY_DELAY_MS,
          };
          return;
        }
        const qr = QRCode.create(result.url, { errorCorrectionLevel: "L" });
        const size = qr.modules.size;
        const nowMs = Date.now();
        modelRef.current = {
          loading: false,
          failed: false,
          size,
          target: qr.modules.data,
          offsets: buildCandidateInviteRevealOffsets(size * size),
          readyAtMs: nowMs,
          expiresAtMs: nowMs + result.ttlSeconds * 1000,
          retryAtMs: 0,
        };
      } catch {
        modelRef.current = {
          ...modelRef.current,
          failed: true,
          retryAtMs: Date.now() + RETRY_DELAY_MS,
        };
      } finally {
        issuingRef.current = false;
      }
    }

    function tick() {
      const model = modelRef.current;
      const nowMs = Date.now();

      if (model.loading || model.failed) {
        if (model.failed && nowMs >= model.retryAtMs) {
          void issue();
        }
      } else if (nowMs >= model.expiresAtMs) {
        // Countdown finished: close the modal instead of issuing another code.
        if (!expiredNotifiedRef.current) {
          expiredNotifiedRef.current = true;
          onExpiredRef.current?.();
        }
      }

      const current = modelRef.current;
      const mosaic = current.loading || current.failed;
      const elapsedMs = nowMs - current.readyAtMs;
      const cells = candidateInviteMosaicCells({
        size: current.size,
        target: mosaic ? null : current.target,
        revealOffsets: mosaic ? null : current.offsets,
        elapsedMs,
      });
      setView({
        size: current.size,
        path: candidateInviteCellsToPath(current.size, cells),
        remainingMs: mosaic
          ? CANDIDATE_INVITE_QR_TTL_SECONDS * 1000
          : Math.max(0, current.expiresAtMs - nowMs),
        failed: current.failed,
      });
    }

    void issue();
    const first = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, CANDIDATE_INVITE_QR_FRAME_MS);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, []);

  const span = view.size + QUIET_ZONE * 2;

  return (
    <div className="mt-4 flex flex-col items-center">
      <div className="aspect-square w-full max-w-[13rem] rounded-2xl border border-rsvd-border bg-rsvd-surface p-2">
        <svg
          viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${span} ${span}`}
          role="img"
          aria-label="단골집 등록 QR 코드"
          shapeRendering="crispEdges"
          className="h-full w-full text-rsvd-text"
        >
          <path d={view.path} fill="currentColor" />
        </svg>
      </div>
      <p
        className="mt-3 text-sm font-medium tabular-nums text-rsvd-text"
        aria-label="QR 코드 남은 시간"
      >
        {formatCandidateInviteCountdown(view.remainingMs)}
      </p>
      {view.failed ? (
        <p className="mt-1 text-xs text-rsvd-danger" role="alert">
          QR 코드를 불러오지 못했습니다. 잠시 후 다시 시도합니다.
        </p>
      ) : null}
    </div>
  );
}