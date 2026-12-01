import { brandLogos } from "@/lib/brand-assets";

type ReservationChatRoomTitleProps = {
  applicantNickname: string;
  spaceName: string;
  className?: string;
  /** Icon size; default matches compact list/header room titles. */
  iconClassName?: string;
};

/**
 * Room title: [profile symbol] applicant → [store symbol] store name.
 * Symbols match profile-header symbol and owner-home store icons (smaller).
 */
export function ReservationChatRoomTitle({
  applicantNickname,
  spaceName,
  className = "",
  iconClassName = "h-3.5 w-3.5",
}: ReservationChatRoomTitleProps) {
  const name = applicantNickname.trim() || "회원";
  const store = spaceName.trim() || "매장";

  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-center gap-1 ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={brandLogos.symbol}
        alt=""
        width={800}
        height={800}
        className={`shrink-0 object-contain ${iconClassName}`}
        aria-hidden="true"
      />
      <span className="min-w-0 truncate">{name}</span>
      <span className="shrink-0 text-rsvd-text-muted" aria-hidden="true">
        →
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={brandLogos.symbolStore}
        alt=""
        width={800}
        height={800}
        className={`shrink-0 object-contain ${iconClassName}`}
        aria-hidden="true"
      />
      <span className="min-w-0 truncate">{store}</span>
    </span>
  );
}
