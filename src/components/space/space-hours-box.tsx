type SpaceHoursBoxProps = {
  lines: string[];
};

/** Soft gray box: open weekdays + one closed-days summary line. */
export function SpaceHoursBox({ lines }: SpaceHoursBoxProps) {
  if (lines.length === 0) {
    return null;
  }

  return (
    <section
      className="mt-4 rounded-xl px-4 py-3 [background-color:color-mix(in_srgb,var(--rsvd-border)_55%,var(--rsvd-surface))]"
      aria-label="영업 시간"
    >
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line} className="text-sm leading-relaxed text-rsvd-text">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
