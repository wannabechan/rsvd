import { AdminSettingsRoutePage } from "@/components/admin/admin-settings-route-page";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";

export default async function AdminSettingsPageRoute() {
  await assertAdminPageAccess();
  return <AdminSettingsRoutePage />;
}
