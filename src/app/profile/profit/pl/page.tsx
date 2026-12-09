import { Suspense } from "react";
import { ProfitSimplePlPage } from "@/components/profile/profit-simple-pl-page";

/** 손익관리 → 간이손익표. */
export default function ProfileProfitPlPage() {
  return (
    <Suspense fallback={null}>
      <ProfitSimplePlPage />
    </Suspense>
  );
}
