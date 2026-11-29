import { OwnerPageShell } from "@/components/owner/owner-page-shell";
import { OwnerSpaceEditForm } from "@/components/owner/owner-space-edit-form";

/** 매장정보관리 — matched store for the signed-in owner. */
export default function OwnerSpaceEditPage() {
  return (
    <OwnerPageShell>
      <h2
        id="owner-space-heading"
        className="mt-[3px] text-sm font-medium text-rsvd-text"
      >
        매장 정보를 입력하세요.
      </h2>
      <hr className="mt-[19px] mb-6 border-0 border-t border-rsvd-border" />
      <OwnerSpaceEditForm />
    </OwnerPageShell>
  );
}
