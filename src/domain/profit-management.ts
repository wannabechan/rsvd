/**
 * Owner 손익관리 / 비용 등록 desk copy and helpers.
 * Keep free of React/Next/DOM.
 */

export const PROFIT_COST_REGISTER_TITLE =
  "비용을 등록하고 손익을 관리하세요.";

export const PROFIT_COST_ADD_ARIA_LABEL = "비용 등록";

export const PROFIT_COST_STORES_EMPTY_MESSAGE = "비용 관리 대상이 없습니다.";

export type ProfitCostStoreOption = {
  id: string;
  name: string;
};

/** Owner-owned stores eligible for 비용 등록 (손익관리 on). */
export function listProfitCostStoreOptions(
  spaces: ReadonlyArray<{
    id: string;
    name: string;
    profitManagementEnabled?: boolean;
  }>,
): ProfitCostStoreOption[] {
  const out: ProfitCostStoreOption[] = [];
  for (const space of spaces) {
    if (!space.profitManagementEnabled) {
      continue;
    }
    out.push({
      id: space.id,
      name: space.name.trim() || "매장",
    });
  }
  return out;
}
