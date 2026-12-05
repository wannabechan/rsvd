import { CHROME_BODY_LOADING_LABEL } from "@/domain/chrome-loading";

/** Shared body loading copy for profile/owner/admin chrome transitions. */
export function ChromeBodyLoadingMessage({
  className = "px-4 py-10",
}: {
  className?: string;
}) {
  return (
    <div className={className}>
      <p
        className="text-sm text-rsvd-text-muted"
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
