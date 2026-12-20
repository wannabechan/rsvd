/**
 * Platform setting: RSV Club (rsvclub2) integration for reservation sharing.
 * Keep free of React/Next/DOM.
 */

/** Default: off — no RSV Club connectivity until admin enables. */
export const RSV_CLUB_INTEGRATION_DEFAULT_ENABLED = false;

export const RSV_CLUB_INTEGRATION_LABEL = "RSV Club 연동";
export const RSV_CLUB_INTEGRATION_DESCRIPTION =
  "켜면 rsvclub2와 예약 공유 API 연동을 허용합니다. 끄면 관련 연결을 모두 차단합니다.";

export const RSV_CLUB_INTEGRATION_CONFIRM_ENABLE =
  "RSV Club 연동을 켜시겠습니까?";
export const RSV_CLUB_INTEGRATION_CONFIRM_DISABLE =
  "RSV Club 연동을 끄시겠습니까? 끄면 rsvclub2와의 연결이 모두 차단되고, 매장별 연동도 모두 꺼집니다.";
export const RSV_CLUB_INTEGRATION_CONFIRM_CANCEL = "취소";
export const RSV_CLUB_INTEGRATION_CONFIRM_SWITCH = "전환";
export const RSV_CLUB_INTEGRATION_SAVE_ERROR =
  "RSV Club 연동 설정을 저장하지 못했습니다.";
export const RSV_CLUB_INTEGRATION_LOAD_ERROR =
  "RSV Club 연동 설정을 불러오지 못했습니다.";

/** Per-store column confirm (매장목록). */
export function formatRsvClubSpaceConfirmEnable(storeName: string): string {
  const name = storeName.trim() || "매장";
  return `${name}의 RSV Club 연동 선택`;
}
export const RSV_CLUB_SPACE_CONFIRM_DISABLE =
  "이 매장의 RSV Club 연동을 끄시겠습니까?";
export const RSV_CLUB_SPACE_SAVE_ERROR =
  "매장 RSV Club 연동 상태를 저장하지 못했습니다.";
export const RSV_CLUB_SPACE_PLATFORM_OFF_ERROR =
  "기본설정의 RSV Club 연동이 꺼져 있어 매장 연동을 켤 수 없습니다.";
export const RSV_CLUB_SPACE_SELECT_ARIA_LABEL = "RSV Club 연계 매장";
export const RSV_CLUB_SPACE_SELECT_PLACEHOLDER = "매장을 선택하세요";
export const RSV_CLUB_SPACE_LIST_ERROR =
  "RSV Club 활성 매장 목록을 불러오지 못했습니다.";
export const RSV_CLUB_SPACE_REQUIRED_ERROR =
  "RSV Club 연계 매장을 선택해야 합니다.";
export const RSV_CLUB_SPACE_NOT_FOUND_ERROR =
  "선택한 RSV Club 매장을 찾을 수 없습니다.";
export const RSV_CLUB_SPACE_ALREADY_LINKED_ERROR =
  "이미 다른 매장에 연동된 RSV Club 매장입니다.";
export const RSV_CLUB_SPACE_CONFIG_ERROR =
  "RSV Club API 연동 설정(RSVCLUB_API_BASE_URL / RSVCLUB_INTEGRATION_SECRET)이 필요합니다.";

/** Active RSV Club store option for linking (id = Mongo ObjectId hex). */
export type RsvClubSpaceOption = {
  id: string;
  name: string;
  /** Club minCapacity — optional, for party-size clamp when linked. */
  minCapacity?: number;
  /** Club maxCapacity — optional, for party-size clamp when linked. */
  maxCapacity?: number;
  /** Club 예약여유일 — Catchtable lead-day exception attribution. */
  reservationLeadDays?: number;
};

export const RSV_CLUB_RESERVATION_SYNC_CAUSE_FALLBACK = "일시적인 오류";

/** `RSV Club 예약 연동에 실패했습니다. ({원인}) 잠시 후 다시 시도해 주세요.` */
export function formatRsvClubReservationSyncError(
  cause: string = RSV_CLUB_RESERVATION_SYNC_CAUSE_FALLBACK,
): string {
  const summary =
    cause.trim() || RSV_CLUB_RESERVATION_SYNC_CAUSE_FALLBACK;
  return `RSV Club 예약 연동에 실패했습니다. (${summary}) 잠시 후 다시 시도해 주세요.`;
}

export const RSV_CLUB_RESERVATION_SYNC_ERROR =
  formatRsvClubReservationSyncError();
export const RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR =
  "RSV Club 예약 취소 연동에 실패했습니다. 잠시 후 다시 시도해 주세요.";
/** Store linked but platform RSV Club toggle is off. */
export const RSV_CLUB_PLATFORM_OFF_FOR_LINKED_SPACE_ERROR =
  "기본설정에서 RSV Club 연동을 켜 주세요.";

export const RSV_CLUB_SYNC_CAUSE_PLATFORM_OFF = "연동이 꺼져 있음";
export const RSV_CLUB_SYNC_CAUSE_SETTINGS_UNAVAILABLE =
  "연동 설정을 확인할 수 없음";
export const RSV_CLUB_SYNC_CAUSE_API_UNCONFIGURED = "API 설정이 없음";
export const RSV_CLUB_SYNC_CAUSE_TIMEOUT = "응답 시간 초과";
export const RSV_CLUB_SYNC_CAUSE_UNREACHABLE = "서버에 연결하지 못함";
export const RSV_CLUB_SYNC_CAUSE_AUTH = "인증에 실패함";
export const RSV_CLUB_SYNC_CAUSE_SPACE_MISSING = "연동 매장을 찾을 수 없음";
export const RSV_CLUB_SYNC_CAUSE_SLOT_CLOSED = "해당 시간이 마감됨";
export const RSV_CLUB_SYNC_CAUSE_PARTY_SIZE = "인원이 맞지 않음";
export const RSV_CLUB_SYNC_CAUSE_LEAD_DAYS = "예약 가능 기간이 아님";
export const RSV_CLUB_SYNC_CAUSE_INVALID_INPUT = "예약 정보를 확인해 주세요";
export const RSV_CLUB_SYNC_CAUSE_MISSING_RESULT = "예약 결과를 확인하지 못함";
export const RSV_CLUB_SYNC_CAUSE_REJECTED = "Club에서 예약을 거절함";

const CLUB_CAUSE_SECRET_RE =
  /https?:|bearer|secret|api[_-]?key|password|authorization/i;

function clipClubCauseText(raw: string): string | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || text.length > 40 || CLUB_CAUSE_SECRET_RE.test(text)) {
    return null;
  }
  return /[가-힣]/.test(text) ? text : null;
}

/**
 * Map Club create failures to a short user-facing cause phrase.
 * Never returns secrets, URLs, or raw stack text.
 */
export function summarizeRsvClubReservationSyncCause(input: {
  status?: number;
  clubError?: string;
  timedOut?: boolean;
  unreachable?: boolean;
  missingReservationId?: boolean;
}): string {
  if (input.timedOut) {
    return RSV_CLUB_SYNC_CAUSE_TIMEOUT;
  }
  if (input.unreachable) {
    return RSV_CLUB_SYNC_CAUSE_UNREACHABLE;
  }
  if (input.missingReservationId) {
    return RSV_CLUB_SYNC_CAUSE_MISSING_RESULT;
  }
  const status = Number(input.status) || 0;
  const clubError = String(input.clubError ?? "").trim();
  const lower = clubError.toLowerCase();

  if (status === 401 || status === 403) {
    return RSV_CLUB_SYNC_CAUSE_AUTH;
  }
  if (
    status === 404 ||
    /space not found|매장을 찾을 수 없|not found/.test(lower)
  ) {
    return RSV_CLUB_SYNC_CAUSE_SPACE_MISSING;
  }
  if (
    status === 409 ||
    /sold[_ ]?out|만석|마감|unavailable|full|occup/.test(lower)
  ) {
    return RSV_CLUB_SYNC_CAUSE_SLOT_CLOSED;
  }
  if (/capacity|guestcount|party|인원/.test(lower)) {
    return RSV_CLUB_SYNC_CAUSE_PARTY_SIZE;
  }
  if (/lead|buffer|여유|too soon|기간|window/.test(lower)) {
    return RSV_CLUB_SYNC_CAUSE_LEAD_DAYS;
  }
  if (status === 400 || status === 422) {
    return (
      clipClubCauseText(clubError) ?? RSV_CLUB_SYNC_CAUSE_INVALID_INPUT
    );
  }
  const clipped = clipClubCauseText(clubError);
  if (clipped) {
    return clipped;
  }
  if (status >= 500 || status === 502 || status === 503) {
    return RSV_CLUB_SYNC_CAUSE_UNREACHABLE;
  }
  if (clubError) {
    return RSV_CLUB_SYNC_CAUSE_REJECTED;
  }
  return RSV_CLUB_RESERVATION_SYNC_CAUSE_FALLBACK;
}

/** True when per-store Club link fields are set (platform gate checked separately). */
export function isRsvClubLinkedSpace(space: {
  rsvClubIntegrationEnabled?: boolean;
  rsvClubSpaceId?: string;
}): boolean {
  return Boolean(
    space.rsvClubIntegrationEnabled &&
      String(space.rsvClubSpaceId ?? "").trim(),
  );
}

/** Display guest name sent to Club: `nickname | rsvd.` */
export function formatRsvClubSyncedGuestName(guestNickname: string): string {
  const base = guestNickname.trim() || "회원";
  if (/\|\s*rsvd\.\s*$/i.test(base)) {
    return base;
  }
  return `${base} | rsvd.`;
}

/** Clamp RSVD max party size to linked Club max when present. */
export function clampPartySizeWithRsvClubMax(
  minPartySize: number,
  maxPartySize: number,
  clubMaxCapacity?: number | null,
): { minPartySize: number; maxPartySize: number } {
  const min = Math.max(1, Math.floor(Number(minPartySize) || 1));
  let max = Math.max(min, Math.floor(Number(maxPartySize) || min));
  const clubMax = Math.floor(Number(clubMaxCapacity) || 0);
  if (clubMax > 0) {
    max = Math.max(min, Math.min(max, clubMax));
  }
  return { minPartySize: min, maxPartySize: max };
}

export type RsvClubLinkSpaceRef = {
  id: string;
  rsvClubIntegrationEnabled?: boolean;
  rsvClubSpaceId?: string;
};

export function normalizeRsvClubSpaceId(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function sortRsvClubSpaceOptions(
  options: readonly RsvClubSpaceOption[],
): RsvClubSpaceOption[] {
  return [...options].sort((a, b) =>
    a.name.localeCompare(b.name, "ko", { sensitivity: "base" }),
  );
}

export function parseRsvClubSpaceOptions(raw: unknown): RsvClubSpaceOption[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const options: RsvClubSpaceOption[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const item = row as Record<string, unknown>;
    const id = normalizeRsvClubSpaceId(item.id);
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!id || !name) {
      continue;
    }
    const minCapacity = Math.floor(Number(item.minCapacity) || 0);
    const maxCapacity = Math.floor(Number(item.maxCapacity) || 0);
    const reservationLeadDays = Math.floor(Number(item.reservationLeadDays));
    options.push({
      id,
      name,
      ...(minCapacity > 0 ? { minCapacity } : {}),
      ...(maxCapacity > 0 ? { maxCapacity } : {}),
      ...(Number.isFinite(reservationLeadDays) && reservationLeadDays >= 0
        ? { reservationLeadDays }
        : {}),
    });
  }
  return sortRsvClubSpaceOptions(options);
}

/** Club space ids already linked on other RSVD stores (exclude current). */
export function collectLinkedRsvClubSpaceIds(
  spaces: readonly RsvClubLinkSpaceRef[],
  exceptSpaceId?: string,
): Set<string> {
  const linked = new Set<string>();
  for (const space of spaces) {
    if (exceptSpaceId && space.id === exceptSpaceId) {
      continue;
    }
    if (!space.rsvClubIntegrationEnabled) {
      continue;
    }
    const clubId = normalizeRsvClubSpaceId(space.rsvClubSpaceId);
    if (clubId) {
      linked.add(clubId);
    }
  }
  return linked;
}

export function filterAvailableRsvClubSpaceOptions(
  options: readonly RsvClubSpaceOption[],
  linkedIds: ReadonlySet<string>,
): RsvClubSpaceOption[] {
  if (linkedIds.size === 0) {
    return [...options];
  }
  return options.filter((option) => !linkedIds.has(option.id));
}

export type RsvClubIntegrationSettings = {
  enabled: boolean;
  /** ISO timestamp of last change; null when never set (default off). */
  updatedAt: string | null;
};

export function createDefaultRsvClubIntegrationSettings(): RsvClubIntegrationSettings {
  return {
    enabled: RSV_CLUB_INTEGRATION_DEFAULT_ENABLED,
    updatedAt: null,
  };
}

export function parseRsvClubIntegrationSettings(
  raw: unknown,
): RsvClubIntegrationSettings {
  const defaults = createDefaultRsvClubIntegrationSettings();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  const row = raw as Record<string, unknown>;
  return {
    enabled: row.enabled === true,
    updatedAt:
      typeof row.updatedAt === "string" && row.updatedAt.trim()
        ? row.updatedAt.trim()
        : null,
  };
}
