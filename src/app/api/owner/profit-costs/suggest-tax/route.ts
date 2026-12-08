import { NextResponse } from "next/server";
import {
  isKnownProfitCostTaxType,
  normalizeProfitCostNameForStorage,
} from "@/domain/profit-management";
import { consumeProfitCostSuggestQuota } from "@/lib/profit-cost-suggest-rate-limit";
import {
  rememberProfitCostTaxType,
  suggestProfitCostTaxType,
} from "@/lib/profit-cost-tax-suggest";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — suggest or remember tax type for a cost name.
 * Body:
 * - { name } → hybrid suggest (cache then LLM). Always { ok: true, taxType }.
 * - { name, taxType } → remember manual pick into cache.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json({ ok: true, taxType: null });
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json({ ok: true, taxType: null });
    }

    const body = (await request.json()) as {
      name?: string;
      taxType?: string;
    };
    const name =
      typeof body.name === "string"
        ? normalizeProfitCostNameForStorage(body.name)
        : "";
    const taxType =
      typeof body.taxType === "string" ? body.taxType.trim() : "";

    if (taxType) {
      if (!isKnownProfitCostTaxType(taxType)) {
        return NextResponse.json({ ok: true });
      }
      await rememberProfitCostTaxType(auth.email, name, taxType);
      return NextResponse.json({ ok: true });
    }

    if (!(await consumeProfitCostSuggestQuota(auth.email))) {
      return NextResponse.json({ ok: true, taxType: null });
    }

    const result = await suggestProfitCostTaxType(auth.email, name);
    return NextResponse.json({
      ok: true,
      taxType: result.taxType,
      confidence: result.confidence,
      source: result.source,
    });
  } catch (error) {
    console.error("owner profit-costs suggest-tax failed", error);
    return NextResponse.json({ ok: true, taxType: null });
  }
}
