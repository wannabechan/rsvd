/**
 * 단골집 등록 요청 모달: 사장님에게 보여주는 초대 QR.
 * Keep free of React/Next/DOM.
 */

/** QR stays valid this long; the modal closes when the countdown hits zero. */
export const CANDIDATE_INVITE_QR_TTL_SECONDS = 2 * 60;

/**
 * After a scan, the owner may take longer than the QR TTL to log in / sign up.
 * The scan pins the invite for this long so the claim still succeeds.
 */
export const CANDIDATE_INVITE_SCAN_TTL_SECONDS = 15 * 60;

export const CANDIDATE_INVITE_QR_BODY =
  "등록을 원하는 단골집 사장님께 아래의 QR코드를 보여주세요. 단골집 사장님의 핸드폰 카메라로 인식하면 단골집 등록이 시작됩니다.";

export const CANDIDATE_INVITE_ADMIN_REQUEST_LABEL =
  "*rsvd. 에게 직접 등록 요청하기";

/** Mosaic phase: how long cells keep flickering before the final QR settles. */
export const CANDIDATE_INVITE_QR_REVEAL_MS = 1400;

/** Mosaic frame interval while flickering (0.25s steps). */
export const CANDIDATE_INVITE_QR_FRAME_MS = 250;

/** Grid size shown before the first real QR exists (QR version 3). */
export const CANDIDATE_INVITE_QR_PLACEHOLDER_SIZE = 29;

/** `m:ss`, counting down from 2:00. Rounds up so the first tick reads 2:00. */
export function formatCandidateInviteCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Per-cell reveal offsets (ms) so the final code settles cell by cell. */
export function buildCandidateInviteRevealOffsets(
  cellCount: number,
  random: () => number = Math.random,
): number[] {
  return Array.from({ length: cellCount }, () =>
    Math.floor(random() * CANDIDATE_INVITE_QR_REVEAL_MS),
  );
}

/**
 * One mosaic frame: cells not yet revealed show noise, revealed cells show the
 * real module. `target` is null while the next QR is still being issued.
 */
export function candidateInviteMosaicCells(input: {
  size: number;
  target: ArrayLike<number> | null;
  revealOffsets: readonly number[] | null;
  elapsedMs: number;
  random?: () => number;
}): boolean[] {
  const random = input.random ?? Math.random;
  const count = input.size * input.size;
  const cells: boolean[] = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const revealed =
      input.target !== null &&
      input.revealOffsets !== null &&
      input.elapsedMs >= (input.revealOffsets[index] ?? 0);
    cells[index] = revealed ? Boolean(input.target![index]) : random() < 0.5;
  }
  return cells;
}

/** Single SVG path (one unit square per dark cell) for a size×size grid. */
export function candidateInviteCellsToPath(
  size: number,
  cells: readonly boolean[],
): string {
  const parts: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (cells[row * size + col]) {
        parts.push(`M${col} ${row}h1v1h-1z`);
      }
    }
  }
  return parts.join("");
}
