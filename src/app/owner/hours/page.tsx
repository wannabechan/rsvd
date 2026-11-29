import { OwnerHoursPanel } from "@/components/owner/owner-hours-panel";
import { OwnerPageShell } from "@/components/owner/owner-page-shell";

/** 영업시간설정 — matched store for the signed-in owner. */
export default function OwnerHoursPage() {
  return (
    <OwnerPageShell>
      <h2
        id="owner-hours-heading"
        className="mt-[3px] text-sm font-medium text-rsvd-text"
      >
        영업 시간을 입력하세요.
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />
      <OwnerHoursPanel />
    </OwnerPageShell>
  );
}
