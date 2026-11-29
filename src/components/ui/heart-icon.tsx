type HeartIconProps = {
  className?: string;
  filled?: boolean;
  strokeWidth?: number;
  /** Keep stroke in CSS pixels (e.g. 3px outline) regardless of icon size. */
  nonScalingStroke?: boolean;
};

/**
 * Heart glyph with room for stroke at the tip.
 * Default 24×24 hearts clip y≈20.5 + stroke against the viewBox.
 */
export function HeartIcon({
  className = "",
  filled = true,
  strokeWidth = 1.5,
  nonScalingStroke = false,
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
      className={`block shrink-0 overflow-visible ${filled ? "fill-current" : "fill-none"} ${className}`}
    >
      <path
        d="M12 20C12 20 4 14.2 4 8.8C4 6.4 5.9 4.6 8.3 4.6C9.8 4.6 11.1 5.4 12 6.7C12.9 5.4 14.2 4.6 15.7 4.6C18.1 4.6 20 6.4 20 8.8C20 14.2 12 20 12 20Z"
        vectorEffect={nonScalingStroke ? "non-scaling-stroke" : undefined}
      />
    </svg>
  );
}
