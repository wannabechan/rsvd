/**
 * Platform-agnostic reservation-chat domain (copy + message shapes).
 * UI shells (web/native) should call these helpers instead of inlining product copy.
 */

export type ChatRole = "system" | "restaurant" | "guest";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: Date;
  showDatePicker?: boolean;
};

/** System speaker label for automated messages. */
export const SYSTEM_SPEAKER = "rsvd.";

export function createReservationStartMessage(spaceName: string): ChatMessage {
  return {
    id: `reservation-${Date.now()}`,
    role: "system",
    text: `안녕하세요. ${spaceName} 예약을 진행합니다. 먼저 예약 희망일을 선택하세요.`,
    createdAt: new Date(),
    showDatePicker: true,
  };
}

export function createReservationCancelMessage(spaceName: string): ChatMessage {
  return {
    id: `reservation-cancel-${Date.now()}`,
    role: "system",
    text: `${spaceName} 예약 진행이 중단되었습니다.`,
    createdAt: new Date(),
  };
}

/** After guest confirms date+time+party on the picker. */
export function createReservationProceedMessage(
  spaceName: string,
  dateKey: string,
  time: string,
  partySize: number,
): ChatMessage {
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return {
    id: `reservation-proceed-${Date.now()}`,
    role: "system",
    text: `${spaceName}의 ${month}월 ${day}일 ${time} ${partySize}명 예약을 진행합니다.`,
    createdAt: new Date(),
  };
}

/** Calendar time-table heading for a selected YYYY-MM-DD. */
export function reservationHopeTimeHeading(
  spaceName: string,
  dateKey: string,
): string {
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `${spaceName} ${month}월 ${day}일의 예약 희망 시간`;
}

/** Calendar party-size heading for a selected date + time. */
export function reservationPartySizeHeading(
  spaceName: string,
  dateKey: string,
  time: string,
): string {
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `${spaceName} ${month}월 ${day}일 ${time} 예약 인원`;
}

export function createGuestMessage(text: string): ChatMessage {
  return {
    id: `guest-${Date.now()}`,
    role: "guest",
    text,
    createdAt: new Date(),
  };
}

export function speakerLabelFor(
  role: ChatRole,
  spaceName: string,
): string | null {
  if (role === "system") {
    return SYSTEM_SPEAKER;
  }
  if (role === "restaurant") {
    return spaceName;
  }
  return null;
}
