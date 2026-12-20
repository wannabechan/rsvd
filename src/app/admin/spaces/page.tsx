import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { AdminSpaceTable } from "@/components/admin/admin-space-table";
import { listCatalogSpaces, purgeExpiredDeactivatedSpaces } from "@/lib/admin-catalog";
import { assertAdminPageAccess } from "@/lib/admin-page-auth";
import { listSpaceCandidates } from "@/lib/admin-space-candidates";
import { purgeReservationChatsForSpace } from "@/lib/reservation-request-store";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";

export default function AdminSpacesPage() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <AdminSpacesContent />
    </Suspense>
  );
}

async function AdminSpacesContent() {
  await connection();
  await assertAdminPageAccess();
  // Backfill inactive catalog spaces for registration-complete candidates.
  await listSpaceCandidates();
  const { purgedIds } = await purgeExpiredDeactivatedSpaces();
  for (const spaceId of purgedIds) {
    await purgeReservationChatsForSpace(spaceId);
  }
  const [spaces, platformRsvClubEnabled] = await Promise.all([
    listCatalogSpaces(),
    isRsvClubIntegrationEnabled(),
  ]);
  return (
    <AdminSpaceTable
      initialSpaces={spaces}
      platformRsvClubEnabled={platformRsvClubEnabled}
    />
  );
}
