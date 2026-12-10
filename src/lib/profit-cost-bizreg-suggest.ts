/**
 * Hybrid vendor 사업자등록번호 suggest: Redis cache → prior costs → OpenAI.
 * High-confidence LLM hits are written back to the cache.
 * Never invents a number without high confidence; prefer null.
 */

import {
  normalizeProfitCostBusinessRegistrationNumber,
  normalizeProfitCostNameForSuggest,
  PROFIT_COST_BIZ_REG_MAX_DIGITS,
  PROFIT_COST_BIZ_REG_SUGGEST_CONFIDENCE_MIN,
  PROFIT_COST_BIZ_REG_SUGGEST_TIMEOUT_MS,
  type ProfitCostBizRegSuggestResult,
} from "@/domain/profit-management";
import { listProfitCostNameMatchSpaceIds } from "@/lib/profit-cost-access";
import {
  profitCostSuggestCacheKey,
  requestProfitCostSuggestJson,
} from "@/lib/profit-cost-suggest-openai";
import { findProfitCostBizRegNoForName } from "@/lib/profit-cost-store";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const CACHE_KEY_PREFIX = "rsvd:profit:bizreg-suggest:v1:";

function cacheKey(ownerEmail: string, normalizedName: string): string {
  return profitCostSuggestCacheKey(CACHE_KEY_PREFIX, ownerEmail, normalizedName);
}

function isStoredBizReg(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= PROFIT_COST_BIZ_REG_MAX_DIGITS &&
    /^\d+$/.test(value)
  );
}

export async function getCachedProfitCostBizRegNo(
  ownerEmail: string,
  costName: string,
): Promise<string | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return null;
  }
  const raw = await getRedis().get<string>(cacheKey(ownerEmail, normalized));
  const digits = normalizeProfitCostBusinessRegistrationNumber(
    typeof raw === "string" ? raw : "",
  );
  return isStoredBizReg(digits) ? digits : null;
}

export async function rememberProfitCostBizRegNo(
  ownerEmail: string,
  costName: string,
  businessRegistrationNumber: string,
): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const normalized = normalizeProfitCostNameForSuggest(costName);
  const digits = normalizeProfitCostBusinessRegistrationNumber(
    businessRegistrationNumber,
  );
  if (!normalized || !isStoredBizReg(digits)) {
    return;
  }
  await getRedis().set(cacheKey(ownerEmail, normalized), digits);
}

type LlmSuggestJson = {
  businessRegistrationNumber?: unknown;
  confidence?: unknown;
};

async function suggestWithOpenAi(
  costName: string,
  signal: AbortSignal,
): Promise<{ businessRegistrationNumber: string | null; confidence: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return { businessRegistrationNumber: null, confidence: 0 };
  }

  const system = [
    "You infer a Korean business registration number (사업자등록번호) for a vendor cost name.",
    "Reply with JSON only: {\"businessRegistrationNumber\": \"10 digits\"|null, \"confidence\": number}.",
    "confidence is 0 to 1.",
    "If a 10-digit number is already embedded in the cost name, extract it.",
    "Only return a number when you are highly confident it is the real registration number for that vendor.",
    "If unsure, return null. Never invent a plausible-looking number.",
  ].join(" ");
  const user = `Cost / vendor name: ${costName}`;

  const parsed = (await requestProfitCostSuggestJson({
    apiKey,
    system,
    user,
    signal,
  })) as LlmSuggestJson | null;
  if (!parsed) {
    return { businessRegistrationNumber: null, confidence: 0 };
  }

  const digits = normalizeProfitCostBusinessRegistrationNumber(
    typeof parsed.businessRegistrationNumber === "string"
      ? parsed.businessRegistrationNumber
      : "",
  );
  const confidenceRaw =
    typeof parsed.confidence === "number" ? parsed.confidence : 0;
  const confidence = Math.max(0, Math.min(1, confidenceRaw));
  if (!isStoredBizReg(digits) || digits.length !== PROFIT_COST_BIZ_REG_MAX_DIGITS) {
    return { businessRegistrationNumber: null, confidence };
  }
  return { businessRegistrationNumber: digits, confidence };
}

/**
 * Cache → prior cost rows with same name → LLM (high confidence only).
 */
export async function suggestProfitCostBizRegNo(
  ownerEmail: string,
  costName: string,
  ownerVerified: boolean,
): Promise<ProfitCostBizRegSuggestResult> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return {
      businessRegistrationNumber: null,
      confidence: 0,
      source: "none",
    };
  }

  const cached = await getCachedProfitCostBizRegNo(ownerEmail, normalized);
  if (cached) {
    return {
      businessRegistrationNumber: cached,
      confidence: 1,
      source: "cache",
    };
  }

  const spaceIds = await listProfitCostNameMatchSpaceIds(
    ownerEmail,
    ownerVerified,
  );
  const local = await findProfitCostBizRegNoForName(spaceIds, normalized);
  if (local) {
    await rememberProfitCostBizRegNo(ownerEmail, normalized, local);
    return {
      businessRegistrationNumber: local,
      confidence: 1,
      source: "local",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, PROFIT_COST_BIZ_REG_SUGGEST_TIMEOUT_MS);

  try {
    const llm = await suggestWithOpenAi(normalized, controller.signal);
    if (
      llm.businessRegistrationNumber &&
      llm.confidence >= PROFIT_COST_BIZ_REG_SUGGEST_CONFIDENCE_MIN
    ) {
      await rememberProfitCostBizRegNo(
        ownerEmail,
        normalized,
        llm.businessRegistrationNumber,
      );
      return {
        businessRegistrationNumber: llm.businessRegistrationNumber,
        confidence: llm.confidence,
        source: "llm",
      };
    }
    return {
      businessRegistrationNumber: null,
      confidence: llm.confidence,
      source: llm.businessRegistrationNumber ? "llm" : "none",
    };
  } catch {
    return {
      businessRegistrationNumber: null,
      confidence: 0,
      source: "none",
    };
  } finally {
    clearTimeout(timer);
  }
}
