import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

type LegacyProfileSymbolPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Legacy `/profile/symbol` → `/profile/chat` (keep query, e.g. ownerVerify). */
export default async function LegacyProfileSymbolPage({
  searchParams,
}: LegacyProfileSymbolPageProps) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") {
      query.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        query.append(key, item);
      }
    }
  }
  const suffix = query.toString();
  redirect(suffix ? `${routes.profileSymbol}?${suffix}` : routes.profileSymbol);
}
