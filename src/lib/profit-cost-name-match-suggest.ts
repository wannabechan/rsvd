/**
 * Hybrid cost-name similarity: Redis cache → local character similarity → OpenAI.
 * Used only on first create (not edit) to offer vendor-name unify choices.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  normalizeProfitCostNameForStorage,
  normalizeProfitCostNameForSuggest,
  pickBestSimilarProfitCostName,
  PROFIT_COST_NAME_MATCH_LOCAL_SIMILARITY_MIN,
  PROFIT_COST_NAME_MATCH_SUGGEST_CONFIDENCE_MIN,
  PROFIT_COST_NAME_MATCH_SUGGEST_TIMEOUT_MS,
  rankProfitCostNamesForLlmMatch,
  type ProfitCostNameMatchSuggestResult,
} from "@/domain/profit-management";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const CACHE_KEY_PREFIX = "rsvd:profit:name-match:v1:";

function cacheKey(ownerEmail: string, normalizedName: string): string {
  return `${CACHE_KEY_PREFIX}${normalizeEmail(ownerEmail)}:${normalizedName}`;
}

function resolveModel(): string {
  const fromEnv = process.env.OPENAI_COST_ACCOUNT_MODEL?.trim();
  return fromEnv || "gpt-6-luna";
}

type CachePayload = {
  /** Confirmed same-vendor canonical name (stripped). */
  matchedName?: string | null;
  /** Stripped names the owner said are a different vendor. */
  distinctFrom?: string[];
};

function normalizeDistinctFrom(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }
    const key = normalizeProfitCostNameForStorage(item);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(key);
  }
  return out;
}

async function readCache(
  ownerEmail: string,
  normalizedName: string,
): Promise<CachePayload | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const raw = await getRedis().get<string | CachePayload>(
    cacheKey(ownerEmail, normalizedName),
  );
  if (raw == null) {
    return null;
  }
  if (typeof raw === "string") {
    const name = raw.trim();
    if (!name || name === "__distinct__") {
      return { matchedName: null, distinctFrom: [] };
    }
    return { matchedName: name, distinctFrom: [] };
  }
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const matched =
    typeof raw.matchedName === "string"
      ? normalizeProfitCostNameForStorage(raw.matchedName)
      : null;
  return {
    matchedName: matched || null,
    distinctFrom: normalizeDistinctFrom(raw.distinctFrom),
  };
}

async function writeCache(
  ownerEmail: string,
  normalizedName: string,
  payload: CachePayload,
): Promise<void> {
  if (!isRedisConfigured() || !normalizedName) {
    return;
  }
  await getRedis().set(cacheKey(ownerEmail, normalizedName), payload);
}

export async function rememberProfitCostNameMatch(
  ownerEmail: string,
  costName: string,
  matchedName: string,
): Promise<void> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  const matched = normalizeProfitCostNameForStorage(matchedName);
  if (!normalized || !matched || normalized === matched) {
    return;
  }
  const previous = (await readCache(ownerEmail, normalized)) ?? {};
  const distinctFrom = (previous.distinctFrom ?? []).filter(
    (row) => row !== matched,
  );
  await writeCache(ownerEmail, normalized, {
    matchedName: matched,
    distinctFrom,
  });
}

export async function rememberProfitCostNameDistinct(
  ownerEmail: string,
  costName: string,
  comparedName: string,
): Promise<void> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  const compared = normalizeProfitCostNameForStorage(comparedName);
  if (!normalized || !compared || normalized === compared) {
    return;
  }
  const previous = (await readCache(ownerEmail, normalized)) ?? {};
  const distinctFrom = normalizeDistinctFrom([
    ...(previous.distinctFrom ?? []),
    compared,
  ]);
  await writeCache(ownerEmail, normalized, {
    matchedName:
      previous.matchedName && previous.matchedName !== compared
        ? previous.matchedName
        : null,
    distinctFrom,
  });
}

type LlmMatchJson = {
  matchedName?: unknown;
  confidence?: unknown;
};

async function suggestWithOpenAi(
  costName: string,
  existingNames: readonly string[],
  signal: AbortSignal,
): Promise<{ matchedName: string | null; confidence: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || existingNames.length === 0) {
    return { matchedName: null, confidence: 0 };
  }

  const system = [
    "You decide whether a newly typed Korean restaurant cost/vendor name refers to the same vendor as one existing name.",
    "Reply with JSON only: {\"matchedName\": string|null, \"confidence\": number}.",
    "confidence is 0 to 1.",
    "matchedName must be copied exactly from the existing names list, or null.",
    "Treat spelling variants, missing spaces, abbreviations, and minor typos of the same vendor as a match.",
    "For short Korean names, 1–2 character substitutions that keep the same stem (e.g. 항제스산 vs 황제수산) are usually the same vendor — prefer a match with confidence >= 0.85.",
    "If it is clearly a different vendor, or you are unsure, set matchedName to null and confidence below 0.5.",
    "Never invent a name outside the existing list.",
  ].join(" ");
  const user = [
    `New cost name: ${costName}`,
    `Existing names: ${JSON.stringify(existingNames)}`,
  ].join("\n");

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: resolveModel(),
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!response.ok) {
    return { matchedName: null, confidence: 0 };
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim() ?? "";
  if (!content) {
    return { matchedName: null, confidence: 0 };
  }

  let parsed: LlmMatchJson;
  try {
    parsed = JSON.parse(content) as LlmMatchJson;
  } catch {
    return { matchedName: null, confidence: 0 };
  }

  const matchedRaw =
    typeof parsed.matchedName === "string" ? parsed.matchedName.trim() : null;
  const confidenceRaw =
    typeof parsed.confidence === "number" ? parsed.confidence : 0;
  const confidence = Math.max(0, Math.min(1, confidenceRaw));
  if (!matchedRaw) {
    return { matchedName: null, confidence };
  }

  const matchedKey = normalizeProfitCostNameForStorage(matchedRaw);
  const allowed = existingNames.find(
    (row) => normalizeProfitCostNameForStorage(row) === matchedKey,
  );
  if (!allowed) {
    return { matchedName: null, confidence };
  }
  return { matchedName: allowed, confidence };
}

/**
 * Exact existing name → no match prompt.
 * Cache same-vendor hit → return immediately.
 * Skip only names previously marked distinct for this typed name.
 * Else local character similarity, then LLM within timeout.
 */
export async function suggestProfitCostNameMatch(
  ownerEmail: string,
  costName: string,
  existingNames: readonly string[],
): Promise<ProfitCostNameMatchSuggestResult> {
  const normalized = normalizeProfitCostNameForSuggest(costName);
  if (!normalized) {
    return { matchedName: null, confidence: 0, source: "none" };
  }

  const unique: string[] = [];
  const seen = new Set<string>();
  let exactExists = false;
  for (const raw of existingNames) {
    const name = raw.trim();
    const key = normalizeProfitCostNameForStorage(name);
    if (!name || !key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (key === normalized) {
      exactExists = true;
      continue;
    }
    unique.push(name);
  }
  if (exactExists || unique.length === 0) {
    return { matchedName: null, confidence: 1, source: "none" };
  }

  const cached = await readCache(ownerEmail, normalized);
  const distinctFrom = new Set(cached?.distinctFrom ?? []);
  if (cached?.matchedName) {
    const cachedKey = normalizeProfitCostNameForStorage(cached.matchedName);
    const stillExists = unique.find(
      (row) => normalizeProfitCostNameForStorage(row) === cachedKey,
    );
    if (stillExists && !distinctFrom.has(cachedKey)) {
      return {
        matchedName: stillExists,
        confidence: 1,
        source: "cache",
      };
    }
  }

  const candidates = unique.filter(
    (row) => !distinctFrom.has(normalizeProfitCostNameForStorage(row)),
  );
  if (candidates.length === 0) {
    return { matchedName: null, confidence: 1, source: "cache" };
  }

  const local = pickBestSimilarProfitCostName(
    normalized,
    candidates,
    PROFIT_COST_NAME_MATCH_LOCAL_SIMILARITY_MIN,
  );
  if (local) {
    // Do not cache until the owner confirms same / distinct in the modal.
    return {
      matchedName: local.name,
      confidence: local.similarity,
      source: "local",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, PROFIT_COST_NAME_MATCH_SUGGEST_TIMEOUT_MS);

  try {
    const llmCandidates = rankProfitCostNamesForLlmMatch(
      normalized,
      candidates,
    );
    const llm = await suggestWithOpenAi(
      normalized,
      llmCandidates,
      controller.signal,
    );
    if (
      llm.matchedName &&
      llm.confidence >= PROFIT_COST_NAME_MATCH_SUGGEST_CONFIDENCE_MIN
    ) {
      return {
        matchedName: llm.matchedName,
        confidence: llm.confidence,
        source: "llm",
      };
    }
    return {
      matchedName: null,
      confidence: llm.confidence,
      source: llm.matchedName ? "llm" : "none",
    };
  } catch {
    return { matchedName: null, confidence: 0, source: "none" };
  } finally {
    clearTimeout(timer);
  }
}
