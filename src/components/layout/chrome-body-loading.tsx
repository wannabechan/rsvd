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
      >
        불러오는 중…
      </p>
    </div>
  );
}
