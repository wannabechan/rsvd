import { brandLogos } from "@/lib/brand-assets";

type ReservationChatRoomTitleProps = {
  applicantNickname: string;
  spaceName: string;
  className?: string;
  /** Icon size; default matches compact list/header room titles. */
  iconClassName?: string;
  /** When set, clicking the applicant nickname triggers this handler (e.g. guest memo modal). */
  onApplicantClick?: () => void;
};

function RoomTitleSymbol({
  src,
  className,
}: {
  src: string;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        maskImage: `url(${src})`,
        WebkitMaskImage: `url(${src})`,
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
      }}
    />
  );
}

/**
 * Room title: [setting symbol] applicant → [store symbol] store name.
 * Glyphs are masked to currentColor so they match the title text.
 */
export function ReservationChatRoomTitle({
  applicantNickname,
  spaceName,
  className = "",
  iconClassName = "h-3.5 w-3.5",
  onApplicantClick,
}: ReservationChatRoomTitleProps) {
  const name = applicantNickname.trim() || "회원";
  const store = spaceName.trim() || "매장";

  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-center gap-1 ${className}`}
    >
      <RoomTitleSymbol src={brandLogos.symbolSetting} className={iconClassName} />
      {onApplicantClick ? (
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onApplicantClick();
          }}
          className="inline-flex min-w-0 items-baseline transition hover:text-rsvd-text"
          aria-label={`${name} 님 메모 열기`}
        >
          <span className="truncate">{name}</span>
          <sup
            className="ml-0.5 shrink-0 text-[0.65em] leading-none"
            aria-hidden="true"
          >
            *
          </sup>
        </button>
      ) : (
        <span className="min-w-0 truncate">{name}</span>
      )}
      <span className="shrink-0" aria-hidden="true">
        →
      </span>
      <RoomTitleSymbol src={brandLogos.symbolStore} className={iconClassName} />
      <span className="min-w-0 truncate">{store}</span>
    </span>
  );
}
