import type { SpaceGuestReservationHoursSummary } from "@/domain/space-reservation-summary";

type SpaceReservationHoursBoxProps = {
  summary: SpaceGuestReservationHoursSummary;
};

/** Replaces weekly hours when this guest has an upcoming visit at the space. */
export function SpaceReservationHoursBox({
  summary,
}: SpaceReservationHoursBoxProps) {
  return (
    <section
      className="mt-4 rounded-xl bg-[#F3F3F3] px-4 py-3"
      aria-label="예약 현황"
    >
      <ul className="space-y-1">
        <li className="text-sm font-bold leading-relaxed text-rsvd-text">
          {summary.upcomingLine}
        </li>
        <li className="text-sm leading-relaxed text-rsvd-text">
          {summary.lastVisitLine}
        </li>
        <li className="text-sm leading-relaxed text-rsvd-text">
          {summary.reservationCountLine}
        </li>
        <li className="text-sm leading-relaxed text-rsvd-text">
          {summary.loyaltyIndexLine}
        </li>
      </ul>
    </section>
  );
}
