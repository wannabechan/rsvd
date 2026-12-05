import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** Bookmark content now lives on the unified 내 정보 page. */
export default function ProfileBookmarkRoute() {
  redirect(routes.profile);
}
