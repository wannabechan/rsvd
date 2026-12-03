/** Temporary layout measurement replica (no auth needed). Delete after use. */
export default async function MeasurePage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const { kind } = await searchParams;
  if (kind === "profile") {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface px-4 pt-4 pb-6">
        <div className="h-[1400px] bg-rsvd-tint" data-mark="tall" />
        <div
          className="mt-auto flex items-center gap-4 pb-[5px] pt-10"
          data-mark="logout-line"
        >
          <button type="button" className="text-xs">
            *로그아웃
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface px-4 pb-6 pt-4">
      <div className="h-[150px] bg-rsvd-tint" />
      <div className="h-[150px] bg-rsvd-surface" />
      <hr className="mt-10 border-0 border-t border-rsvd-border" />
      <div className="mt-[46px] h-[52px] rounded-xl border border-rsvd-border bg-rsvd-bg" />
      <p
        className="mt-auto px-0 pb-[5px] pt-10 text-left text-xs font-normal text-rsvd-text-muted"
        data-mark="unlike-note"
      >
        *단골집 취소는 최초 예약 1회 이후 가능합니다.
      </p>
    </div>
  );
}
