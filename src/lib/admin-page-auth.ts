/**
 * Server gate for desktop /admin RSC pages.
 * Client AdminGate still handles SPA chrome; this stops privileged
 * catalog/user/candidate payloads from rendering before the session check.
 */

import { connection } from "next/server";
import { redirect } from "next/navigation";
import { resolveUserRole } from "@/lib/admin";
import { routes } from "@/lib/routes";
import { readSessionEmail } from "@/lib/session";

export async function assertAdminPageAccess(): Promise<void> {
  await connection();
  const session = await readSessionEmail();
  if (!session.ok) {
    redirect(routes.login);
  }
  if (resolveUserRole(session.email) !== "admin") {
    redirect(routes.profileCalendar);
  }
}
