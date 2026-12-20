/**
 * Owner calendar 예약 N팀 modal order and dividers.
 * Keep free of React/Next/DOM.
 */

export type OwnerDayModalSortRow = {
  time: string;
  spaceName: string;
  guestNickname: string;
};

/** Owner 예약 N팀 modal: store name → time → nickname (가나다). */
export function compareOwnerDayModalReservations(
  a: OwnerDayModalSortRow,
  b: OwnerDayModalSortRow,
): number {
  return (
    a.spaceName.localeCompare(b.spaceName, "ko") ||
    a.time.localeCompare(b.time) ||
    a.guestNickname.localeCompare(b.guestNickname, "ko")
  );
}

export type OwnerDayModalDividerKind = "store" | "within";

/** Divider above a modal row: darker between stores, lighter within a store. */
export function ownerDayModalDividerKind(
  previousSpaceName: string | null,
  spaceName: string,
): OwnerDayModalDividerKind | null {
  if (previousSpaceName == null) {
    return null;
  }
  return previousSpaceName === spaceName ? "within" : "store";
}
