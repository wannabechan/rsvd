import { OwnerPageShell } from "@/components/owner/owner-page-shell";
import { OwnerSpaceEditForm } from "@/components/owner/owner-space-edit-form";

/** 새 매장 추가 — complete-info entry; 저장하면 사장님 계정에 연결됩니다. */
export default function OwnerNewSpacePage() {
  return (
    <OwnerPageShell>
      <OwnerSpaceEditForm mode="new" />
    </OwnerPageShell>
  );
}
