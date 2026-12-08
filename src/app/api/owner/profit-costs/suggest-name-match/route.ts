import { NextResponse } from "next/server";
import { normalizeProfitCostNameForStorage } from "@/domain/profit-management";
import { listOwnedProfitEnabledSpaceIds } from "@/lib/admin-catalog";
import {
  rememberProfitCostNameDistinct,
  rememberProfitCostNameMatch,
  suggestProfitCostNameMatch,
} from "@/lib/profit-cost-name-match-suggest";
import { consumeProfitCostSuggestQuota } from "@/lib/profit-cost-suggest-rate-limit";
import { listDistinctProfitCostNamesForSpaceIds } from "@/lib/profit-cost-store";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — suggest or remember a similar existing cost name.
 * Body:
 * - { name } → hybrid suggest. Always { ok: true, matchedName }.
 * - { name, matchedName, same: true } → remember same vendor.
 * - { name, matchedName, same: false } → remember distinct vendor.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json({ ok: true, matchedName: null });
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as {
      name?: string;
      matchedName?: string;
      same?: boolean;
    };
    const name =
      typeof body.name === "string"
        ? normalizeProfitCostNameForStorage(body.name)
        : "";
    const matchedName =
      typeof body.matchedName === "string"
        ? normalizeProfitCostNameForStorage(body.matchedName)
        : "";

    if (matchedName && typeof body.same === "boolean") {
      if (body.same) {
        await rememberProfitCostNameMatch(auth.email, name, matchedName);
      } else {
        await rememberProfitCostNameDistinct(auth.email, name, matchedName);
      }
      return NextResponse.json({ ok: true });
    }

    if (!(await consumeProfitCostSuggestQuota(auth.email))) {
      return NextResponse.json({ ok: true, matchedName: null });
    }

    const spaceIds = await listOwnedProfitEnabledSpaceIds(auth.email);
    const existingNames =
      await listDistinctProfitCostNamesForSpaceIds(spaceIds);
    const result = await suggestProfitCostNameMatch(
      auth.email,
      name,
      existingNames,
    );
    return NextResponse.json({
      ok: true,
      matchedName: result.matchedName,
      confidence: result.confidence,
      source: result.source,
    });
  } catch (error) {
    console.error("owner profit-costs suggest-name-match failed", error);
    return NextResponse.json({ ok: true, matchedName: null });
  }
}
