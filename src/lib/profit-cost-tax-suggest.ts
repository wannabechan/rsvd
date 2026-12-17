/**
 * Hybrid cost tax-type suggest: Redis cache first, then OpenAI LLM.
 * High-confidence LLM hits are written back to the cache.
 */

import {
  isSuggestableProfitCostTaxType,
  normalizeProfitCostNameForSuggest,
  PROFIT_COST_TAX_SUGGEST_CONFIDENCE_MIN,
  PROFIT_COST_TAX_SUGGEST_OPTIONS,
  PROFIT_COST_TAX_SUGGEST_TIMEOUT_MS,
  type ProfitCostTaxSuggestResult,
  type ProfitCostTaxType,
} from "@/domain/profit-management";
import {
  profitCostSuggestCacheKey,
  requestProfitCostSuggestJson,
} from "@/lib/profit-cost-suggest-openai";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const CACHE_KEY_PREFIX = "rsvd:profit:tax-suggest:v1:";

function cacheKey(ownerEmail: string, normalizedName: string): string {
  return profitCostSuggestCacheKey(CACHE_KEY_PREFIX, ownerEmail, normalizedName);
}

export async function getCachedProfitCostTaxType(
  ownerEmail: string,
  costName: string,
): Promise<ProfitCostTaxType | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return null;
  }
  const raw = await getRedis().get<string>(cacheKey(ownerEmail, normalized));
  const taxType = typeof raw === "string" ? raw.trim() : "";
  if (!isSuggestableProfitCostTaxType(taxType)) {
    return null;
  }
  return taxType;
}

export async function rememberProfitCostTaxType(
  ownerEmail: string,
  costName: string,
  taxType: string,
): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const normalized = normalizeProfitCostNameForSuggest(costName);
  const trimmed = taxType.trim();
  // 해당없음 is manual-only — do not cache for name-based autofill.
  if (!normalized || !isSuggestableProfitCostTaxType(trimmed)) {
    return;
  }
  await getRedis().set(cacheKey(ownerEmail, normalized), trimmed);
}

type LlmSuggestJson = {
  taxType?: unknown;
  confidence?: unknown;
};

async function suggestWithOpenAi(
  costName: string,
  signal: AbortSignal,
): Promise<{ taxType: ProfitCostTaxType | null; confidence: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return { taxType: null, confidence: 0 };
  }

  const system = [
    "You classify a Korean restaurant cost name as taxable (과세) or tax-exempt (비과세).",
    "Reply with JSON only: {\"taxType\": \"과세\"|\"비과세\"|null, \"confidence\": number}.",
    "confidence is 0 to 1.",
    "Typical 과세: 식자재·음료·소모품·광고·외주 등 일반 매입.",
    "Typical 비과세: 일부 인건비·이자·세금공과금 성격 등; if unsure prefer null.",
    "Never invent a value outside 과세/비과세. Never return 해당없음.",
  ].join(" ");
  const user = [
    `Cost name: ${costName}`,
    `Allowed taxType: ${JSON.stringify(PROFIT_COST_TAX_SUGGEST_OPTIONS)}`,
  ].join("\n");

  const parsed = (await requestProfitCostSuggestJson({
    apiKey,
    system,
    user,
    signal,
  })) as LlmSuggestJson | null;
  if (!parsed) {
    return { taxType: null, confidence: 0 };
  }

  const taxTypeRaw =
    typeof parsed.taxType === "string" ? parsed.taxType.trim() : "";
  const confidenceRaw =
    typeof parsed.confidence === "number" ? parsed.confidence : 0;
  const confidence = Math.max(0, Math.min(1, confidenceRaw));
  if (!isSuggestableProfitCostTaxType(taxTypeRaw)) {
    return { taxType: null, confidence };
  }
  return { taxType: taxTypeRaw, confidence };
}

/**
 * Cache hit → return immediately.
 * Otherwise LLM within timeout; persist only when confidence is high enough.
 */
export async function suggestProfitCostTaxType(
  ownerEmail: string,
  costName: string,
): Promise<ProfitCostTaxSuggestResult> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return { taxType: null, confidence: 0, source: "none" };
  }

  const cached = await getCachedProfitCostTaxType(ownerEmail, normalized);
  if (cached) {
    return {
      taxType: cached,
      confidence: 1,
      source: "cache",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, PROFIT_COST_TAX_SUGGEST_TIMEOUT_MS);

  try {
    const llm = await suggestWithOpenAi(normalized, controller.signal);
    if (
      llm.taxType &&
      llm.confidence >= PROFIT_COST_TAX_SUGGEST_CONFIDENCE_MIN
    ) {
      await rememberProfitCostTaxType(ownerEmail, normalized, llm.taxType);
      return {
        taxType: llm.taxType,
        confidence: llm.confidence,
        source: "llm",
      };
    }
    return {
      taxType: null,
      confidence: llm.confidence,
      source: llm.taxType ? "llm" : "none",
    };
  } catch {
    return { taxType: null, confidence: 0, source: "none" };
  } finally {
    clearTimeout(timer);
  }
}
