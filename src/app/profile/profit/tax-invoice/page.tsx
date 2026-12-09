import { Suspense } from "react";
import { ProfitTaxInvoicePage } from "@/components/profile/profit-tax-invoice-page";

/** 손익관리 → (세금)계산서확인 (증빙 자료 확인). */
export default function ProfileProfitTaxInvoicePage() {
  return (
    <Suspense fallback={null}>
      <ProfitTaxInvoicePage />
    </Suspense>
  );
}
