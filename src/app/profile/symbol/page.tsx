import { redirect } from "next/navigation";
import { pathWithSearchParams, routes } from "@/lib/routes";

type LegacyProfileSymbolPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Legacy `/profile/symbol` → `/profile/chat` (keep query, e.g. ownerVerify). */
export default async function LegacyProfileSymbolPage({
  searchParams,
}: LegacyProfileSymbolPageProps) {
  redirect(pathWithSearchParams(routes.profileSymbol, await searchParams));
}