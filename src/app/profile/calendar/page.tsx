import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { ProfileCalendarPage } from "@/components/profile/profile-calendar-page";
import {
  listCatalogSpacesCached,
  listPublicSpacesCached,
} from "@/lib/catalog-request-cache";
import { readSessionEmail } from "@/lib/session";

export default function ProfileCalendarRoute() {
  return (
    <Suspense
      fallback={
        <ChromeBodyLoadingMessage className="bg-rsvd-surface px-4 pt-4" />
      }
    >
      <ProfileCalendarRouteContent />
    </Suspense>
  );
}

async function ProfileCalendarRouteContent() {
  await connection();
  const [session] = await Promise.all([
    readSessionEmail(),
    listCatalogSpacesCached(),
  ]);
  const spaces = await listPublicSpacesCached(
    session.ok ? session.email : undefined,
  );
  return <ProfileCalendarPage spaces={spaces} />;
}
