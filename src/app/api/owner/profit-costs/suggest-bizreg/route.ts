import { NextResponse } from "next/server";
import {
  normalizeProfitCostBusinessRegistrationNumber,
  normalizeProfitCostNameForStorage,
} from "@/domain/profit-management";
import {
  rememberProfitCostBizRegNo,
  suggestProfitCostBizRegNo,
} from "@/lib/profit-cost-bizreg-suggest";
import { consumeProfitCostSuggestQuota } from "@/lib/profit-cost-suggest-rate-limit";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — suggest or remember 사업자등록번호 for a cost name.
 * Body:
 * - { name } → hybrid suggest (cache → prior costs → LLM).
 * - { name, businessRegistrationNumber } → remember into cache.
 */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json({
        ok: true,
        businessRegistrationNumber: null,
      });
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json({
        ok: true,
        businessRegistrationNumber: null,
      });
    }

    const body = (await request.json()) as {
      name?: string;
      businessRegistrationNumber?: string;
    };
    const name =
      typeof body.name === "string"
        ? normalizeProfitCostNameForStorage(body.name)
        : "";
    const businessRegistrationNumber =
      typeof body.businessRegistrationNumber === "string"
        ? normalizeProfitCostBusinessRegistrationNumber(
            body.businessRegistrationNumber,
          )
        : "";

    if (body.businessRegistrationNumber !== undefined) {
      if (businessRegistrationNumber) {
        await rememberProfitCostBizRegNo(
          auth.email,
          name,
          businessRegistrationNumber,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (!(await consumeProfitCostSuggestQuota(auth.email))) {
      return NextResponse.json({
        ok: true,
        businessRegistrationNumber: null,
      });
    }

    const result = await suggestProfitCostBizRegNo(
      auth.email,
      name,
      Boolean(auth.user.ownerVerified),
    );
    return NextResponse.json({
      ok: true,
      businessRegistrationNumber: result.businessRegistrationNumber,
      confidence: result.confidence,
      source: result.source,
    });
  } catch (error) {
    console.error("owner profit-costs suggest-bizreg failed", error);
    return NextResponse.json({
      ok: true,
      businessRegistrationNumber: null,
    });
  }
}
