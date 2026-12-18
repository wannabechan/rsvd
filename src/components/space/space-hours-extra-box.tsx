type SpaceHoursExtraBoxProps = {
  lines: string[];
  /** First line uses danger color (upcoming reservation presence). */
  dangerFirstLine?: boolean;
  "aria-label"?: string;
};

/**
 * Same chrome as {@link SpaceHoursBox}, for loyalty / reservation extras
 * under the weekly hours box (no internal divider).
 */
export function SpaceHoursExtraBox({
  lines,
  dangerFirstLine = false,
  "aria-label": ariaLabel = "추가 정보",
}: SpaceHoursExtraBoxProps) {
  const cleaned = lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (cleaned.length === 0) {
    return null;
  }

  return (
    <section
      className="mt-4 rounded-xl border border-rsvd-border px-4 py-3"
      aria-label={ariaLabel}
    >
      <ul className="space-y-1">
        {cleaned.map((line, index) => (
          <li
            key={`${index}:${line}`}
            className={`text-sm leading-relaxed ${
              dangerFirstLine && index === 0
                ? "text-rsvd-danger"
                : "text-rsvd-text"
            }`}
          >
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
