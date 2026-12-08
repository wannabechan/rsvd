import { CHROME_BODY_LOADING_LABEL } from "@/domain/chrome-loading";

/**
 * Shared body loading copy for profile/owner/admin chrome transitions.
 * Default vertical offset matches desk titles (`px-4 pt-4` + `mt-[3px]`).
 */
export function ChromeBodyLoadingMessage({
  className = "px-4 pt-4",
}: {
  className?: string;
}) {
  return (
    <div className={className}>
      <p
        className="mt-[3px] text-sm leading-5 text-rsvd-text-muted"
        role="status"
        aria-live="polite"
        aria-label={CHROME_BODY_LOADING_LABEL}
      >
        <span aria-hidden="true">
          {CHROME_BODY_LOADING_LABEL}
          <span className="rsvd-loading-dots" />
        </span>
      </p>
    </div>
  );
}
