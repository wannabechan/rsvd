import { NextResponse } from "next/server";
import {
  isKnownProfitCostAccount,
  normalizeProfitCostNameForStorage,
} from "@/domain/profit-management";
import {
  rememberProfitCostAccount,
  suggestProfitCostAccount,
} from "@/lib/profit-cost-account-suggest";
import { consumeProfitCostSuggestQuota } from "@/lib/profit-cost-suggest-rate-limit";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — suggest or remember a cost account for a cost name.
 * Body:
 * - { name } → hybrid suggest (cache then LLM). Always { ok: true, account }.
 * - { name, account } → remember manual pick into cache.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json({ ok: true, account: null });
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json({ ok: true, account: null });
    }

    const body = (await request.json()) as {
      name?: string;
      account?: string;
    };
    const name =
      typeof body.name === "string"
        ? normalizeProfitCostNameForStorage(body.name)
        : "";
    const account =
      typeof body.account === "string" ? body.account.trim() : "";

    if (account) {
      if (!isKnownProfitCostAccount(account)) {
        return NextResponse.json({ ok: true });
      }
      await rememberProfitCostAccount(auth.email, name, account);
      return NextResponse.json({ ok: true });
    }

    if (!(await consumeProfitCostSuggestQuota(auth.email))) {
      return NextResponse.json({ ok: true, account: null });
    }

    const result = await suggestProfitCostAccount(auth.email, name);
    return NextResponse.json({
      ok: true,
      account: result.account,
      confidence: result.confidence,
      source: result.source,
    });
  } catch (error) {
    console.error("owner profit-costs suggest-account failed", error);
    // Quiet failure for UX: client opens combo without selection.
    return NextResponse.json({ ok: true, account: null });
  }
}
