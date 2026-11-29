type HeartIconProps = {
  className?: string;
  filled?: boolean;
  strokeWidth?: number;
};

/**
 * Heart glyph with room for stroke at the tip.
 * Default 24×24 hearts clip y≈20.5 + stroke against the viewBox.
 */
export function HeartIcon({
  className = "",
  filled = true,
  strokeWidth = 1.5,
}: HeartIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      overflow="visible"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`block shrink-0 overflow-visible ${className}`}
    >
      <path d="M12 20.2 10.4 18.8C5.9 14.7 3.2 12.2 3.2 9.05 3.2 6.45 5.25 4.4 7.85 4.4c1.5 0 2.95.7 3.85 1.8.9-1.1 2.35-1.8 3.85-1.8 2.6 0 4.65 2.05 4.65 4.65 0 3.15-2.7 5.65-7.2 9.75Z" />
    </svg>
  );
}
