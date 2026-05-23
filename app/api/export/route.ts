import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";

export interface Receipt {
  id: string;
  date: string;
  merchant: string;
  total: number | null;
  category: string;
  cardLastFour: string;
  processedAt: string;
}

export async function POST(req: NextRequest) {
  try {
    const receipts: Receipt[] = await req.json();

    if (!Array.isArray(receipts) || receipts.length === 0) {
      return NextResponse.json({ error: "No receipts provided" }, { status: 400 });
    }

    const workbook = XLSX.utils.book_new();

    // Group receipts by card last four digits
    const groups: Record<string, Receipt[]> = {};
    for (const receipt of receipts) {
      const key = receipt.cardLastFour
        ? `Card ...${receipt.cardLastFour}`
        : "Unknown Card";
      if (!groups[key]) groups[key] = [];
      groups[key].push(receipt);
    }

    const headers = ["Date", "Merchant", "Total ($)", "Category", "Processed At"];

    for (const [sheetName, sheetReceipts] of Object.entries(groups)) {
      const rows = sheetReceipts
        .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
        .map((r) => [
          r.date || "",
          r.merchant || "",
          r.total != null ? r.total : "",
          r.category || "",
          new Date(r.processedAt).toLocaleDateString(),
        ]);

      const totalSum = sheetReceipts.reduce(
        (sum, r) => sum + (r.total ?? 0),
        0
      );

      const sheetData = [
        headers,
        ...rows,
        [],
        ["", "TOTAL", Number(totalSum.toFixed(2)), "", ""],
      ];

      const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

      // Column widths
      worksheet["!cols"] = [
        { wch: 12 },
        { wch: 30 },
        { wch: 12 },
        { wch: 20 },
        { wch: 14 },
      ];

      // Safe sheet name (max 31 chars, no special chars)
      const safeName = sheetName.replace(/[\\/:*?[\]]/g, "-").slice(0, 31);
      XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
    }

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(buffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="receipts-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("export error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Export failed" },
      { status: 500 }
    );
  }
}
