import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminUsersTable } from "@/components/admin/admin-users-table";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";
import { listCatalogUsers } from "@/lib/admin-catalog";

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <AdminUsersContent />
    </Suspense>
  );
}

async function AdminUsersContent() {
  await connection();
  await assertAdminPageAccess();
  const users = await listCatalogUsers();
  return <AdminUsersTable users={users} />;
}
