import { connection } from "next/server";
import { Suspense } from "react";
import { SpaceList } from "@/components/space/space-list";
import { listPublicSpaces } from "@/lib/admin-catalog";
import { readSessionEmail } from "@/lib/session";

export default function SpacePage() {
  return (
    <Suspense
      fallback={
        <div className="px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
      }
    >
      <SpacePageContent />
    </Suspense>
  );
}

async function SpacePageContent() {
  await connection();
  const session = await readSessionEmail();
  const spaces = await listPublicSpaces(session.ok ? session.email : undefined);
  return <SpaceList spaces={spaces} />;
}
