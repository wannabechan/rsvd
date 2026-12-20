/**
 * Tiny reservation-chat label used by the global header.
 * Keep this module free of the full chat domain so the shell bundle stays small.
 */

export function reservationChatInProgressLabel(
  applicantNickname: string,
  spaceName: string,
): string {
  const name = applicantNickname.trim() || "회원";
  const store = spaceName.trim() || "매장";
  return `${name} → ${store}`;
}
