/**
 * Shared OpenAI JSON-mode call for the profit-cost suggest modules
 * (account / tax type / business registration / vendor name match).
 */

import { normalizeEmail } from "@/domain/auth";

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
const DEFAULT_SUGGEST_MODEL = "gpt-6-luna";

export function profitCostSuggestCacheKey(
  cachePrefix: string,
  ownerEmail: string,
  normalizedName: string,
): string {
  return `${cachePrefix}${normalizeEmail(ownerEmail)}:${normalizedName}`;
}

export function resolveProfitCostSuggestModel(): string {
  const fromEnv = process.env.OPENAI_COST_ACCOUNT_MODEL?.trim();
  return fromEnv || DEFAULT_SUGGEST_MODEL;
}

/**
 * Sends a system + user prompt in JSON mode and returns the parsed JSON value.
 * Returns null on HTTP failure, empty content, or invalid JSON.
 */
export async function requestProfitCostSuggestJson(input: {
  apiKey: string;
  system: string;
  user: string;
  signal: AbortSignal;
}): Promise<unknown | null> {
  const response = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
    method: "POST",
    signal: input.signal,
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: resolveProfitCostSuggestModel(),
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
    }),
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim() ?? "";
  if (!content) {
    return null;
  }

  try {
    return JSON.parse(content) as unknown;
  } catch {
    return null;
  }
}
