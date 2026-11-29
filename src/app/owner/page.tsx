import { OwnerPageShell } from "@/components/owner/owner-page-shell";
import { OwnerSpaceEditForm } from "@/components/owner/owner-space-edit-form";

/** 매장정보관리 — matched store for the signed-in owner. */
export default function OwnerSpacePage() {
  return (
    <OwnerPageShell>
      <OwnerSpaceEditForm />
    </OwnerPageShell>
  );
}
