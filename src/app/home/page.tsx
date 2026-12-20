import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { SpaceList } from "@/components/space/space-list";
import { toHomeFeedSpaceItem } from "@/domain/space";
import {
  listCatalogSpacesCached,
  listPublicSpacesCached,
} from "@/lib/catalog-request-cache";
import { readSessionEmail } from "@/lib/session";

export default function HomePage() {
  return (
    <Suspense fallback={<ChromeBodyLoadingMessage />}>
      <HomePageContent />
    </Suspense>
  );
}

async function HomePageContent() {
  await connection();
  const [session] = await Promise.all([
    readSessionEmail(),
    listCatalogSpacesCached(),
  ]);
  const spaces = await listPublicSpacesCached(
    session.ok ? session.email : undefined,
  );
  return <SpaceList spaces={spaces.map(toHomeFeedSpaceItem)} />;
}
