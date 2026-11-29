import { OwnerExceptionsPanel } from "@/components/owner/owner-exceptions-panel";
import { OwnerPageShell } from "@/components/owner/owner-page-shell";

/** 예외영업시간설정 — matched store for the signed-in owner. */
export default function OwnerExceptionsPage() {
  return (
    <OwnerPageShell>
      <h2
        id="owner-exceptions-heading"
        className="mt-[3px] text-sm font-medium text-rsvd-text"
      >
        예외 휴무일 / 예외 영업일을 입력하세요.
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />
      <OwnerExceptionsPanel mode="list" />
    </OwnerPageShell>
  );
}
