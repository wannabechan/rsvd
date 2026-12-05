import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** Legacy `/space` list → `/home`. Detail stays at `/space/:id`. */
export default function LegacySpaceListPage() {
  redirect(routes.spaceList);
}
