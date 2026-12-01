import { connection } from "next/server";
import { Suspense } from "react";
import { ProfileCalendarPage } from "@/components/profile/profile-calendar-page";
import { listPublicSpaces } from "@/lib/admin-catalog";
import { readSessionEmail } from "@/lib/session";

export default function ProfileCalendarRoute() {
  return (
    <Suspense
      fallback={
        <div className="bg-rsvd-surface px-4 py-10">
          <p className="text-sm text-rsvd-text-muted">불러오는 중…</p>
        </div>
      }
    >
      <ProfileCalendarRouteContent />
    </Suspense>
  );
}

async function ProfileCalendarRouteContent() {
  await connection();
  const session = await readSessionEmail();
  const spaces = await listPublicSpaces(session.ok ? session.email : undefined);
  return <ProfileCalendarPage spaces={spaces} />;
}
