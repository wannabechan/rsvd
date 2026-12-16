/**
 * OpenAI fallback when Catchtable rule parse is incomplete / ambiguous.
 */

import {
  CATCHTABLE_AI_SYSTEM_PROMPT,
  draftFromCatchtableAiJson,
  type CatchtableMessageKind,
  type CatchtableReservationDraft,
} from "@/domain/catchtable-message";
import { requestProfitCostSuggestJson } from "@/lib/profit-cost-suggest-openai";

function resolveOpenAiApiKey(): string {
  return (
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.OPENAI_COST_ACCOUNT_API_KEY?.trim() ||
    ""
  );
}

export async function enrichCatchtableDraftWithAi(input: {
  message: string;
  fallbackKind?: CatchtableMessageKind | null;
  signal?: AbortSignal;
}): Promise<CatchtableReservationDraft | null> {
  const apiKey = resolveOpenAiApiKey();
  if (!apiKey) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  if (input.signal) {
    if (input.signal.aborted) {
      controller.abort();
    } else {
      input.signal.addEventListener("abort", () => controller.abort(), {
        once: true,
      });
    }
  }
  try {
    const json = await requestProfitCostSuggestJson({
      apiKey,
      system: CATCHTABLE_AI_SYSTEM_PROMPT,
      user: input.message.slice(0, 6000),
      signal: controller.signal,
    });
    if (!json || typeof json !== "object") {
      return null;
    }
    const kind = (json as { kind?: unknown }).kind;
    if (kind === "unknown") {
      return null;
    }
    return draftFromCatchtableAiJson(json, input.fallbackKind ?? null);
  } catch (error) {
    console.error("enrichCatchtableDraftWithAi failed", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
