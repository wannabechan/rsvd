"use client";

import { useEffect, useState } from "react";
import {
  resolveProfitDeskPeriodYm,
  type ProfitCostPeriodOption,
} from "@/domain/profit-management";
import {
  getProfitSelectedPeriodYm,
  setProfitSelectedPeriodYm,
} from "@/lib/profit-selected-period";

/**
 * Shared `YYYY-MM` for 증빙 / 간이손익 desks.
 * Re-reads sessionStorage on mount (SSR has none). Does not write the fallback
 * latest month into shared storage — cost range filters stay intact until the
 * user explicitly picks a month.
 */
export function useSyncedProfitDeskPeriodYm(
  monthOptions: readonly Pick<ProfitCostPeriodOption, "value">[],
  fallbackPeriodYm?: string,
): [string, (periodYm: string) => void] {
  const [periodYm, setPeriodYm] = useState(() =>
    resolveProfitDeskPeriodYm({
      sharedPeriodYm: getProfitSelectedPeriodYm(),
      monthOptions,
      fallbackPeriodYm,
    }),
  );

  useEffect(() => {
    setPeriodYm(
      resolveProfitDeskPeriodYm({
        sharedPeriodYm: getProfitSelectedPeriodYm(),
        monthOptions,
        fallbackPeriodYm,
      }),
    );
  }, [monthOptions, fallbackPeriodYm]);

  function selectPeriodYm(next: string) {
    setPeriodYm(next);
    setProfitSelectedPeriodYm(next);
  }

  return [periodYm, selectPeriodYm];
}
