import { OwnerExceptionsPanel } from "@/components/owner/owner-exceptions-panel";
import { OwnerPageShell } from "@/components/owner/owner-page-shell";

type OwnerExceptionEditPageProps = {
  params: Promise<{ exceptionId: string }>;
};

/** 예외 날짜 수정 — owner mobile. */
export default async function OwnerExceptionEditPage({
  params,
}: OwnerExceptionEditPageProps) {
  const { exceptionId } = await params;
  return (
    <OwnerPageShell>
      <h2
        id="owner-exception-edit-heading"
        className="mt-[3px] text-sm font-medium text-rsvd-text"
      >
        예외 휴무일 / 예외 영업일을 입력하세요.
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />
      <OwnerExceptionsPanel mode="form" exceptionId={exceptionId} />
    </OwnerPageShell>
  );
}
