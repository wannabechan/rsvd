import { Suspense } from "react";
import { ProfitManagementPage } from "@/components/profile/profit-management-page";

/** 손익관리 — 비용 관리 페이지. */
export default function ProfileProfitPage() {
  return (
    <Suspense fallback={null}>
      <ProfitManagementPage />
    </Suspense>
  );
}
