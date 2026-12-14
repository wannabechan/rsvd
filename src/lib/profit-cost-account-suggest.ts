/**
 * Hybrid cost-account suggest: Redis cache first, then OpenAI LLM.
 * High-confidence LLM hits are written back to the cache.
 */

import {
  isKnownProfitCostAccount,
  listProfitCostAccountsForSuggest,
  normalizeProfitCostNameForSuggest,
  PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN,
  PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS,
  type ProfitCostAccountSuggestResult,
} from "@/domain/profit-management";
import {
  profitCostSuggestCacheKey,
  requestProfitCostSuggestJson,
} from "@/lib/profit-cost-suggest-openai";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const CACHE_KEY_PREFIX = "rsvd:profit:account-suggest:v1:";

function cacheKey(ownerEmail: string, normalizedName: string): string {
  return profitCostSuggestCacheKey(CACHE_KEY_PREFIX, ownerEmail, normalizedName);
}

export async function getCachedProfitCostAccount(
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
  const raw = await getRedis().get<string>(
    cacheKey(ownerEmail, normalized),
  );
  const account = typeof raw === "string" ? raw.trim() : "";
  if (!account || !isKnownProfitCostAccount(account)) {
    return null;
  }
  return account;
}

export async function rememberProfitCostAccount(
  ownerEmail: string,
  costName: string,
  account: string,
): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const normalized = normalizeProfitCostNameForSuggest(costName);
  const trimmedAccount = account.trim();
  if (!normalized || !isKnownProfitCostAccount(trimmedAccount)) {
    return;
  }
  await getRedis().set(cacheKey(ownerEmail, normalized), trimmedAccount);
}

type LlmSuggestJson = {
  account?: unknown;
  confidence?: unknown;
};

async function suggestWithOpenAi(
  costName: string,
  signal: AbortSignal,
): Promise<{ account: string | null; confidence: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return { account: null, confidence: 0 };
  }

  const accounts = listProfitCostAccountsForSuggest();
  const system = [
    "You classify a Korean restaurant cost name into exactly one account from the allowed list.",
    "Reply with JSON only: {\"account\": string|null, \"confidence\": number}.",
    "confidence is 0 to 1.",
    "If unsure or no good match, set account to null and confidence below 0.5.",
    "Never invent an account outside the allowed list.",
  ].join(" ");
  const user = [
    `Cost name: ${costName}`,
    `Allowed accounts: ${JSON.stringify(accounts)}`,
  ].join("\n");

  const parsed = (await requestProfitCostSuggestJson({
    apiKey,
    system,
    user,
    signal,
  })) as LlmSuggestJson | null;
  if (!parsed) {
    return { account: null, confidence: 0 };
  }

  const account =
    typeof parsed.account === "string" ? parsed.account.trim() : null;
  const confidenceRaw =
    typeof parsed.confidence === "number" ? parsed.confidence : 0;
  const confidence = Math.max(0, Math.min(1, confidenceRaw));
  if (!account || !isKnownProfitCostAccount(account)) {
    return { account: null, confidence };
  }
  return { account, confidence };
}

/**
 * Cache hit → return immediately.
 * Otherwise LLM within timeout; persist only when confidence is high enough.
 */
export async function suggestProfitCostAccount(
  ownerEmail: string,
  costName: string,
): Promise<ProfitCostAccountSuggestResult> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return { account: null, confidence: 0, source: "none" };
  }

  const cached = await getCachedProfitCostAccount(ownerEmail, normalized);
  if (cached) {
    return {
      account: cached,
      confidence: 1,
      source: "cache",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, PROFIT_COST_ACCOUNT_SUGGEST_TIMEOUT_MS);

  try {
    const llm = await suggestWithOpenAi(normalized, controller.signal);
    if (
      llm.account &&
      llm.confidence >= PROFIT_COST_ACCOUNT_SUGGEST_CONFIDENCE_MIN
    ) {
      await rememberProfitCostAccount(ownerEmail, normalized, llm.account);
      return {
        account: llm.account,
        confidence: llm.confidence,
        source: "llm",
      };
    }
    return {
      account: null,
      confidence: llm.confidence,
      source: llm.account ? "llm" : "none",
    };
  } catch {
    return { account: null, confidence: 0, source: "none" };
  } finally {
    clearTimeout(timer);
  }
}
