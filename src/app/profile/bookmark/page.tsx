import { connection } from "next/server";
import { Suspense } from "react";
import { ChromeBodyLoadingMessage } from "@/components/layout/chrome-body-loading";
import { ProfileBookmarkPage } from "@/components/profile/profile-bookmark-page";
import { listPublicSpaces } from "@/lib/admin-catalog";
import { readSessionEmail } from "@/lib/session";

export default function ProfileBookmarkRoute() {
  return (
    <Suspense
      fallback={
        <ChromeBodyLoadingMessage className="bg-rsvd-surface px-4 py-10" />
      }
    >
      <ProfileBookmarkRouteContent />
    </Suspense>
  );
}

async function ProfileBookmarkRouteContent() {
  await connection();
  const session = await readSessionEmail();
  const spaces = await listPublicSpaces(session.ok ? session.email : undefined);
  return <ProfileBookmarkPage spaces={spaces} />;
}
