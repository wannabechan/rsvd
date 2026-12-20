import { AdminSpaceEditForm } from "@/components/admin/admin-space-edit-form";
import { createBlankAdminSpace } from "@/domain/admin-space";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

export default async function AdminSpaceNewPage() {
  await assertAdminPageAccess();
  return <AdminSpaceEditForm mode="create" space={createBlankAdminSpace()} />;
}
