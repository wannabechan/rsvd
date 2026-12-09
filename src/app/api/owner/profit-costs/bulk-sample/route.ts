import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import {
  PROFIT_COST_BULK_EXCEL_DESCRIPTIONS,
  PROFIT_COST_BULK_EXCEL_HEADERS,
  PROFIT_COST_BULK_MAX_ROWS,
  PROFIT_COST_BULK_PAYMENT_STATUS_OPTIONS,
} from "@/domain/profit-cost-bulk";
import {
  currentProfitCostPeriodYm,
  listProfitCostAccounts,
  PROFIT_COST_TAX_OPTIONS,
} from "@/domain/profit-management";
import { requireOwnerSession } from "@/lib/session";

/** GET — download sample `.xlsx` for owner bulk cost upload. */
export async function GET() {
  try {
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("비용목록");
    const optionsSheet = workbook.addWorksheet("_options", {
      state: "veryHidden",
    });

    const accounts = listProfitCostAccounts();
    PROFIT_COST_TAX_OPTIONS.forEach((v, i) => {
      optionsSheet.getCell(`A${i + 1}`).value = v;
    });
    accounts.forEach((v, i) => {
      optionsSheet.getCell(`B${i + 1}`).value = v;
    });
    PROFIT_COST_BULK_PAYMENT_STATUS_OPTIONS.forEach((v, i) => {
      optionsSheet.getCell(`C${i + 1}`).value = v;
    });

    sheet.columns = [
      { width: 22 },
      { width: 14 },
      { width: 14 },
      { width: 18 },
      { width: 14 },
      { width: 16 },
      { width: 18 },
      { width: 18 },
    ];

    const headerRow = sheet.addRow([...PROFIT_COST_BULK_EXCEL_HEADERS]);
    headerRow.font = { bold: true };
    headerRow.alignment = { vertical: "middle", horizontal: "center" };

    const descRow = sheet.addRow([...PROFIT_COST_BULK_EXCEL_DESCRIPTIONS]);
    descRow.font = { size: 10, color: { argb: "FF64716A" } };
    descRow.alignment = { vertical: "middle", horizontal: "center" };

    const now = new Date();
    const sampleDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    sheet.addRow([
      "예시업체",
      150000,
      PROFIT_COST_TAX_OPTIONS[0],
      accounts[0] ?? "식자재",
      currentProfitCostPeriodYm(now),
      PROFIT_COST_BULK_PAYMENT_STATUS_OPTIONS[0],
      sampleDate,
      "1208800767",
    ]);

    const taxFormula = `_options!$A$1:$A$${PROFIT_COST_TAX_OPTIONS.length}`;
    const accountFormula = `_options!$B$1:$B$${accounts.length}`;
    const payFormula = `_options!$C$1:$C$${PROFIT_COST_BULK_PAYMENT_STATUS_OPTIONS.length}`;

    const lastRow = 2 + PROFIT_COST_BULK_MAX_ROWS;
    for (let r = 3; r <= lastRow; r += 1) {
      sheet.getCell(`C${r}`).dataValidation = {
        type: "list",
        allowBlank: false,
        formulae: [taxFormula],
      };
      sheet.getCell(`D${r}`).dataValidation = {
        type: "list",
        allowBlank: false,
        formulae: [accountFormula],
      };
      sheet.getCell(`F${r}`).dataValidation = {
        type: "list",
        allowBlank: false,
        formulae: [payFormula],
      };
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="rsvd-cost-sample.xlsx"; filename*=UTF-8\'\'rsvd-%EB%B9%84%EC%9A%A9%EB%93%B1%EB%A1%9D-%EC%83%98%ED%94%8C.xlsx',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("owner profit-costs bulk-sample GET failed", error);
    return NextResponse.json(
      { ok: false, error: "샘플 파일 생성에 실패했습니다." },
      { status: 500 },
    );
  }
}
