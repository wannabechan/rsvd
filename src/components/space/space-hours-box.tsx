type SpaceHoursBoxProps = {
  lines: string[];
  /** Shown below a divider under the hours (non-reserved case). */
  loyaltyIndexLine?: string | null;
};

/** Soft gray box: open weekdays + one closed-days summary line. */
export function SpaceHoursBox({ lines, loyaltyIndexLine = null }: SpaceHoursBoxProps) {
  const loyaltyLine =
    typeof loyaltyIndexLine === "string" ? loyaltyIndexLine.trim() : "";
  const hasLoyalty = loyaltyLine.length > 0;
  if (lines.length === 0 && !hasLoyalty) {
    return null;
  }

  return (
    <section
      className="mt-4 rounded-xl border border-rsvd-border px-4 py-3"
      aria-label="영업 시간"
    >
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line} className="text-sm leading-relaxed text-rsvd-text">
            {line}
          </li>
        ))}
        {hasLoyalty && lines.length > 0 ? (
          <li aria-hidden="true" className="py-[2px]">
            <hr className="border-0 border-t border-rsvd-border" />
          </li>
        ) : null}
        {hasLoyalty ? (
          <li className="text-sm leading-relaxed text-rsvd-text">
            {loyaltyLine}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
