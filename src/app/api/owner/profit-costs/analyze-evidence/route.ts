import { NextResponse } from "next/server";
import type { ProfitEvidenceAiMatch } from "@/domain/profit-tax-invoice";
import { requestProfitCostSuggestJson } from "@/lib/profit-cost-suggest-openai";
import { consumeProfitEvidenceAiQuota } from "@/lib/profit-cost-suggest-rate-limit";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

const AI_TIMEOUT_MS = 25_000;
const MAX_ENTRIES = 80;
const MAX_RECORDS = 200;
const MIN_CONFIDENCE = 0.85;
/** Reject oversized JSON before parse (entries+records are already capped). */
const MAX_BODY_BYTES = 128 * 1024;

type CandidateEntryInput = {
  entryId: string;
  name: string;
  amount: number;
  taxType: string;
  paymentMethod: string;
  appliedPeriod: string;
  businessRegistrationNumber: string;
};

type CandidateRecordInput = {
  recordId: string;
  kind: "taxInvoice" | "invoice" | "cashReceipt";
  appliedPeriod: string;
  amount: number;
  vendorName: string;
  businessRegistrationNumber: string;
};

const SYSTEM_PROMPT = [
  "You are a Korean accounting assistant matching remaining unmatched business cost entries against unused Hometax purchase evidence records (세금계산서, 계산서, 매입지출증빙).",
  "Deterministic matches were already handled. Your job is ONLY to find high-confidence remaining matches that code logic missed:",
  "- Missing or mistyped business registration numbers where vendorName clearly corresponds to the cost entry name (e.g., brand/colloquial name vs legal entity name).",
  "- Forward split: 2+ cost entries ↔ 1 evidence record. Prefer same vendor. All cost entries AND the record MUST share the same appliedPeriod (YYYY-MM). Cost amounts may sum to the record amount within ±100 KRW.",
  "- Reverse split: 1 cost entry ↔ 2+ evidence records. Prefer same vendor. The cost AND all records MUST share the same appliedPeriod. Record amounts may sum to the cost amount within ±100 KRW.",
  "- Same vendor where amounts match within ±100 KRW (1:1) and taxType may differ (e.g., 과세 vs 비과세).",
  "Strict rules:",
  "- Only return matches with confidence >= 0.85.",
  "- Never guess when |amount difference| > 100 KRW (1:1, cost-sum vs record, or record-sum vs cost), when appliedPeriod differs for a split match, or when multiple candidates are equally plausible.",
  "- Forward split: one match object per cost entryId, all pointing at the same recordId (each entryId once).",
  "- Reverse split: multiple match objects with the same entryId, each pointing at a different recordId (each recordId once in that group).",
  "- Do not mix forward and reverse for the same entryId/recordId.",
  '- Return ONLY a JSON object with shape: { "matches": [{ "entryId": string, "recordId": string, "confidence": number }] }.',
].join("\n");

function sanitizeEntries(raw: unknown): CandidateEntryInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: CandidateEntryInput[] = [];
  for (const item of raw.slice(0, MAX_ENTRIES)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const entryId = typeof obj.entryId === "string" ? obj.entryId.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const amount = typeof obj.amount === "number" ? Math.round(obj.amount) : 0;
    const appliedPeriod =
      typeof obj.appliedPeriod === "string" ? obj.appliedPeriod.trim() : "";
    if (!entryId || amount <= 0 || !appliedPeriod) continue;
    out.push({
      entryId,
      name: name.slice(0, 80),
      amount,
      taxType: typeof obj.taxType === "string" ? obj.taxType.trim() : "",
      paymentMethod:
        typeof obj.paymentMethod === "string" ? obj.paymentMethod.trim() : "",
      appliedPeriod,
      businessRegistrationNumber:
        typeof obj.businessRegistrationNumber === "string"
          ? obj.businessRegistrationNumber.replace(/\D/g, "").slice(0, 12)
          : "",
    });
  }
  return out;
}

function sanitizeRecords(raw: unknown): CandidateRecordInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: CandidateRecordInput[] = [];
  for (const item of raw.slice(0, MAX_RECORDS)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const recordId =
      typeof obj.recordId === "string" ? obj.recordId.trim() : "";
    const kind = obj.kind;
    if (
      !recordId ||
      (kind !== "taxInvoice" && kind !== "invoice" && kind !== "cashReceipt")
    ) {
      continue;
    }
    const amount = typeof obj.amount === "number" ? Math.round(obj.amount) : 0;
    const appliedPeriod =
      typeof obj.appliedPeriod === "string" ? obj.appliedPeriod.trim() : "";
    if (amount <= 0 || !appliedPeriod) continue;
    out.push({
      recordId,
      kind,
      appliedPeriod,
      amount,
      vendorName:
        typeof obj.vendorName === "string"
          ? obj.vendorName.trim().slice(0, 80)
          : "",
      businessRegistrationNumber:
        typeof obj.businessRegistrationNumber === "string"
          ? obj.businessRegistrationNumber.replace(/\D/g, "").slice(0, 12)
          : "",
    });
  }
  return out;
}

/**
 * POST — Pass 2 AI assist for unmatched profit cost entries vs unused Hometax evidence.
 * Always fails soft with `{ ok: true, matches: [] }` so Pass 1 results remain intact.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json({ ok: true, matches: [] });
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement || !auth.user.ownerVerified) {
      return NextResponse.json({ ok: true, matches: [] });
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
    if (!apiKey) {
      return NextResponse.json({ ok: true, matches: [] });
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (
      Number.isFinite(contentLength) &&
      contentLength > 0 &&
      contentLength > MAX_BODY_BYTES
    ) {
      return NextResponse.json({ ok: true, matches: [] });
    }

    const body = (await request.json()) as {
      entries?: unknown;
      records?: unknown;
    };
    const entries = sanitizeEntries(body.entries);
    const records = sanitizeRecords(body.records);

    if (entries.length === 0 || records.length === 0) {
      return NextResponse.json({ ok: true, matches: [] });
    }

    if (!(await consumeProfitEvidenceAiQuota(auth.email))) {
      return NextResponse.json({ ok: true, matches: [] });
    }

    const validEntryIds = new Set(entries.map((e) => e.entryId));
    const validRecordIds = new Set(records.map((r) => r.recordId));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    let parsed: unknown = null;
    try {
      parsed = await requestProfitCostSuggestJson({
        apiKey,
        system: SYSTEM_PROMPT,
        user: JSON.stringify({ entries, records }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const rawMatches =
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { matches?: unknown }).matches)
        ? ((parsed as { matches: unknown[] }).matches ?? [])
        : [];

    const matches: ProfitEvidenceAiMatch[] = [];
    const seenPairs = new Set<string>();
    for (const item of rawMatches) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const entryId = typeof obj.entryId === "string" ? obj.entryId.trim() : "";
      const recordId =
        typeof obj.recordId === "string" ? obj.recordId.trim() : "";
      const confidence =
        typeof obj.confidence === "number" ? obj.confidence : 0;
      const pairKey = `${entryId}::${recordId}`;
      if (
        !validEntryIds.has(entryId) ||
        !validRecordIds.has(recordId) ||
        seenPairs.has(pairKey) ||
        confidence < MIN_CONFIDENCE
      ) {
        continue;
      }
      seenPairs.add(pairKey);
      matches.push({ entryId, recordId, confidence });
    }

    return NextResponse.json({ ok: true, matches });
  } catch (error) {
    console.error("owner profit-costs analyze-evidence failed", error);
    return NextResponse.json({ ok: true, matches: [] });
  }
}
