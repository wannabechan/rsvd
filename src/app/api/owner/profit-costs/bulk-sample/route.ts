import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import {
  listProfitCostBulkAppliedPeriodOptions,
  PROFIT_COST_BULK_EXCEL_HEADERS,
  PROFIT_COST_BULK_MAX_ROWS,
  PROFIT_COST_BULK_PAYMENT_METHOD_OPTIONS,
} from "@/domain/profit-cost-bulk";
import {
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

    const now = new Date();
    const accounts = listProfitCostAccounts();
    const periodOptions = listProfitCostBulkAppliedPeriodOptions(now);

    PROFIT_COST_TAX_OPTIONS.forEach((v, i) => {
      optionsSheet.getCell(`A${i + 1}`).value = v;
    });
    accounts.forEach((v, i) => {
      optionsSheet.getCell(`B${i + 1}`).value = v;
    });
    periodOptions.forEach((v, i) => {
      optionsSheet.getCell(`C${i + 1}`).value = v;
    });
    PROFIT_COST_BULK_PAYMENT_METHOD_OPTIONS.forEach((v, i) => {
      optionsSheet.getCell(`D${i + 1}`).value = v;
    });

    sheet.columns = [
      { width: 22 },
      { width: 14 },
      { width: 14 },
      { width: 18 },
      { width: 14 },
      { width: 16 },
      { width: 14 },
    ];

    const headerRow = sheet.addRow([...PROFIT_COST_BULK_EXCEL_HEADERS]);
    headerRow.font = { bold: true };
    headerRow.alignment = { vertical: "middle", horizontal: "center" };

    const sampleRow = sheet.addRow([
      "예시마트",
      150000,
      "과세",
      "식자재",
      "2027-01",
      new Date(Date.UTC(2027, 0, 13)),
      "카드",
    ]);
    sampleRow.font = { color: { argb: "FF64716A" } };

    const taxFormula = `_options!$A$1:$A$${PROFIT_COST_TAX_OPTIONS.length}`;
    const accountFormula = `_options!$B$1:$B$${accounts.length}`;
    const periodFormula = `_options!$C$1:$C$${periodOptions.length}`;
    const methodFormula = `_options!$D$1:$D$${PROFIT_COST_BULK_PAYMENT_METHOD_OPTIONS.length}`;

    const strictListValidation = (formula: string): ExcelJS.DataValidation => ({
      type: "list",
      allowBlank: false,
      formulae: [formula],
      showErrorMessage: true,
      errorStyle: "error",
      errorTitle: "입력 오류",
      error: "목록에서 값을 선택하세요.",
    });

    const amountValidation: ExcelJS.DataValidation = {
      type: "whole",
      operator: "greaterThan",
      allowBlank: false,
      formulae: [0],
      showErrorMessage: true,
      errorStyle: "error",
      errorTitle: "입력 오류",
      error: "0보다 큰 숫자만 입력하세요.",
    };

    const dateValidation: ExcelJS.DataValidation = {
      type: "date",
      operator: "between",
      allowBlank: false,
      formulae: [new Date(Date.UTC(2000, 0, 1)), new Date(Date.UTC(2099, 11, 31))],
      showErrorMessage: true,
      errorStyle: "error",
      errorTitle: "입력 오류",
      error: "캘린더에서 날짜를 선택하세요.",
    };

    const lastRow = 2 + PROFIT_COST_BULK_MAX_ROWS;
    for (let r = 2; r <= lastRow; r += 1) {
      const amountCell = sheet.getCell(`B${r}`);
      amountCell.numFmt = "#,##0";
      amountCell.dataValidation = amountValidation;

      sheet.getCell(`C${r}`).dataValidation = strictListValidation(taxFormula);
      sheet.getCell(`D${r}`).dataValidation =
        strictListValidation(accountFormula);
      sheet.getCell(`E${r}`).dataValidation =
        strictListValidation(periodFormula);

      const dateCell = sheet.getCell(`F${r}`);
      dateCell.numFmt = "yyyy-mm-dd";
      dateCell.dataValidation = dateValidation;

      sheet.getCell(`G${r}`).dataValidation =
        strictListValidation(methodFormula);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="rsvd_cost_sample.xlsx"; filename*=UTF-8''${encodeURIComponent("rsvd_비용등록샘플.xlsx")}`,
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
