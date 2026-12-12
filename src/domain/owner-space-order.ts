/**
 * Owner store thumbnail display order — pure helpers / copy (no React/DOM).
 */

export const OWNER_SPACE_ORDER_BUTTON_LABEL = "정렬";
export const OWNER_SPACE_ORDER_MODAL_TITLE = "매장 순서 정렬";
export const OWNER_SPACE_ORDER_CANCEL_LABEL = "취소";
export const OWNER_SPACE_ORDER_SAVE_LABEL = "저장";
export const OWNER_SPACE_ORDER_MOVE_UP_LABEL = "위로";
export const OWNER_SPACE_ORDER_MOVE_DOWN_LABEL = "아래로";
export const OWNER_SPACE_ORDER_SAVE_ERROR =
  "매장 순서를 저장하지 못했습니다.";
export const OWNER_SPACE_ORDER_INCOMPLETE_NAME = "매장 정보 미작성";

/**
 * Reorders `items` so that known ids follow `orderedIds`, then appends any
 * remaining items in their original relative order.
 */
export function applyOwnerSpaceOrder<T extends { id: string }>(
  items: readonly T[],
  orderedIds: readonly string[],
): T[] {
  if (items.length <= 1 || orderedIds.length === 0) {
    return [...items];
  }
  const byId = new Map(items.map((item) => [item.id, item]));
  const used = new Set<string>();
  const next: T[] = [];
  for (const id of orderedIds) {
    const item = byId.get(id);
    if (!item || used.has(id)) {
      continue;
    }
    next.push(item);
    used.add(id);
  }
  for (const item of items) {
    if (!used.has(item.id)) {
      next.push(item);
    }
  }
  return next;
}

/** Moves the item at `fromIndex` to `toIndex` (clamped). */
export function moveOwnerSpaceOrderItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [removed] = next.splice(fromIndex, 1);
  if (!removed) {
    return [...items];
  }
  next.splice(toIndex, 0, removed);
  return next;
}

/**
 * Validates a submitted order against the owner's live space ids.
 * Returns null when the payload is not a full permutation of owned ids.
 */
export function normalizeOwnerSpaceOrderPayload(
  spaceIds: unknown,
  ownedSpaceIds: readonly string[],
): string[] | null {
  if (!Array.isArray(spaceIds) || ownedSpaceIds.length === 0) {
    return null;
  }
  if (spaceIds.length !== ownedSpaceIds.length) {
    return null;
  }
  const owned = new Set(ownedSpaceIds);
  const seen = new Set<string>();
  const next: string[] = [];
  for (const raw of spaceIds) {
    if (typeof raw !== "string") {
      return null;
    }
    const id = raw.trim();
    if (!id || !owned.has(id) || seen.has(id)) {
      return null;
    }
    seen.add(id);
    next.push(id);
  }
  return next.length === ownedSpaceIds.length ? next : null;
}
