import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Server missing GEMINI_API_KEY configuration." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No PDF file uploaded." }, { status: 400 });
    }

    if (file.type !== "application/pdf") {
      return NextResponse.json({ error: "Only PDF files are supported." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Pdf = Buffer.from(arrayBuffer).toString("base64");

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          inlineData: {
            mimeType: "application/pdf",
            data: base64Pdf,
          },
        },
        `Extract all bank statement transactions from this PDF (including scanned image-based PDFs) into structured accounting rows.
Strict Rules:
1. Year-End Rollover: Check the statement period in the header. If a statement crosses year-end (e.g., Dec to Jan) and rows only show DD/MM, infer the exact YYYY-MM-DD year transition accurately.
2. Multi-line Descriptions: Merge wrapped multi-line descriptions belonging to a single transaction into one clean row. Never split one transaction into multiple rows.
3. Single-Column Amounts & CR/DR: If debits and credits share one column with minus signs (-), parentheses, or CR/DR suffixes, split them accurately:
   - Money out / DR / negative -> put positive plain number string in "debit" (e.g. "184.17"), leave "credit" "".
   - Money in / CR / positive deposit -> put positive plain number string in "credit" (e.g. "4200.00"), leave "debit" "".
4. Running Balance: Extract the printed "balance" for each row as a plain number string (e.g. "6512.40"), or "" if not shown. Also extract statement "openingBalance" and "closingBalance" from the summary/header if present.
5. Assign a concise accounting Category (Income, Software, Hosting, Meals, Office supplies, Transfer, Utilities, Fee, etc.).
6. Ignore headers, footers, page numbers, and summary lines.`,
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bankName: { type: Type.STRING },
            currency: { type: Type.STRING },
            openingBalance: {
              type: Type.STRING,
              description: "Opening balance number string if printed, else empty",
            },
            closingBalance: {
              type: Type.STRING,
              description: "Closing balance number string if printed, else empty",
            },
            transactions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  date: { type: Type.STRING },
                  description: { type: Type.STRING },
                  category: { type: Type.STRING },
                  debit: { type: Type.STRING },
                  credit: { type: Type.STRING },
                  balance: { type: Type.STRING },
                },
                required: ["date", "description", "category", "debit", "credit", "balance"],
              },
            },
          },
          required: ["transactions"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    const txs = parsed.transactions || [];

    const parseNum = (val?: string) => {
      if (!val) return null;
      const cleaned = val.replace(/[^0-9.-]/g, "");
      const num = parseFloat(cleaned);
      return isNaN(num) ? null : num;
    };

    const openingBal = parseNum(parsed.openingBalance);
    const closingBal = parseNum(parsed.closingBalance);
    let running = openingBal;
    let mismatchCount = 0;

    const reconciledTransactions = txs.map((tx: Record<string, string>, idx: number) => {
      const debit = parseNum(tx.debit) || 0;
      const credit = parseNum(tx.credit) || 0;
      const printedBal = parseNum(tx.balance);
      let balanceMismatch = false;

      if (idx === 0 && running === null && printedBal !== null) {
        running = printedBal;
      } else if (running !== null) {
        const expected = Number((running + credit - debit).toFixed(2));
        if (printedBal !== null && Math.abs(expected - printedBal) > 0.01) {
          balanceMismatch = true;
          mismatchCount++;
          running = printedBal;
        } else {
          running = expected;
        }
      }

      return {
        ...tx,
        balanceMismatch,
      };
    });

    let closingMismatch = false;
    if (running !== null && closingBal !== null && Math.abs(running - closingBal) > 0.01) {
      closingMismatch = true;
    }

    return NextResponse.json({
      bankName: parsed.bankName || "",
      currency: parsed.currency || "",
      openingBalance: parsed.openingBalance || "",
      closingBalance: parsed.closingBalance || "",
      mismatchCount,
      closingMismatch,
      transactions: reconciledTransactions,
    });
  } catch (error) {
    console.error("PDF conversion error:", error);
    return NextResponse.json(
      { error: "Failed to parse PDF statement. Please ensure it is a valid statement." },
      { status: 500 }
    );
  }
}