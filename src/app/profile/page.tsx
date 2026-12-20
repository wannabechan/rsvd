import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { ProfileSettingsPage } from "@/components/profile/profile-settings-page";
import {
  listCatalogSpacesCached,
  listPublicSpacesCached,
} from "@/lib/catalog-request-cache";
import { readSessionEmail } from "@/lib/session";

export default function ProfileRoute() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <ProfileRouteContent />
    </Suspense>
  );
}

async function ProfileRouteContent() {
  await connection();
  const [session] = await Promise.all([
    readSessionEmail(),
    listCatalogSpacesCached(),
  ]);
  const spaces = await listPublicSpacesCached(
    session.ok ? session.email : undefined,
  );
  return <ProfileSettingsPage spaces={spaces} />;
}
