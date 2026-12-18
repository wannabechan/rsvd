"use client";

import { createSessionSelectedSpaceStore } from "@/lib/session-selected-space-store";

const PERIOD_YM_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

const profitSelectedPeriod = createSessionSelectedSpaceStore(
  "rsvd:profit:selected-period-ym",
);

/** Shared `YYYY-MM` across 비용등록 / 증빙자료확인 / 간이손익. */
export function getProfitSelectedPeriodYm(): string | null {
  const raw = profitSelectedPeriod.get();
  if (!raw || !PERIOD_YM_RE.test(raw)) {
    return null;
  }
  return raw;
}

export function setProfitSelectedPeriodYm(periodYm: string | null): void {
  const trimmed = typeof periodYm === "string" ? periodYm.trim() : "";
  if (!trimmed || !PERIOD_YM_RE.test(trimmed)) {
    profitSelectedPeriod.clear();
    return;
  }
  profitSelectedPeriod.set(trimmed);
}

export function clearProfitSelectedPeriodYm(): void {
  profitSelectedPeriod.clear();
}
