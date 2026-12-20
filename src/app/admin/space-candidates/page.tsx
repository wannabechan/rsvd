import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminSpaceCandidatesTable } from "@/components/admin/admin-space-candidates-table";
import { listCatalogUsers } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";
import { listSpaceCandidates } from "@/lib/admin-space-candidates";

export default function AdminSpaceCandidatesPage() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <AdminSpaceCandidatesContent />
    </Suspense>
  );
}

async function AdminSpaceCandidatesContent() {
  await connection();
  await assertAdminPageAccess();
  const [candidates, users] = await Promise.all([
    listSpaceCandidates(),
    listCatalogUsers(),
  ]);
  return (
    <AdminSpaceCandidatesTable
      initialCandidates={candidates}
      users={users}
    />
  );
}
