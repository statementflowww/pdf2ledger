import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { checkConversionRateLimit } from "../../lib/rate-limit";

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024;
function getClientIp(req: NextRequest) {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function parseNum(val?: string) {
  if (!val?.trim()) return null;
  const cleaned = val.replace(/,/g, "").replace(/[^0-9.-]/g, "");
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

async function readBoundedBody(body: ReadableStream<Uint8Array> | null): Promise<Blob | null> {
  if (!body) return new Blob();
  const reader = body.getReader();
  const chunks: ArrayBuffer[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return null;
    }
    const copy = new ArrayBuffer(value.byteLength);
    new Uint8Array(copy).set(value);
    chunks.push(copy);
  }

  return new Blob(chunks);
}

export async function POST(req: NextRequest) {
  try {
    const contentLength = Number(req.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return NextResponse.json({ error: "PDF exceeds the 4 MiB upload limit." }, { status: 413 });
    }

    const ip = getClientIp(req);
    const limit = await checkConversionRateLimit(ip);
    const rateHeaders = {
      "X-RateLimit-Limit": "5",
      "X-RateLimit-Window": "60 seconds",
    };
    if (limit.unavailable) {
      return NextResponse.json(
        { error: "Conversion rate limiting is unavailable. Please try again later." },
        { status: 503, headers: rateHeaders }
      );
    }
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many conversion requests. Please wait one minute and try again." },
        { status: 429, headers: { ...rateHeaders, "Retry-After": String(limit.retryAfter ?? 60) } }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Server missing GEMINI_API_KEY configuration." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const boundedBody = await readBoundedBody(req.body);
    if (!boundedBody) {
      return NextResponse.json({ error: "PDF exceeds the 4 MiB upload limit." }, { status: 413 });
    }

    let formData: FormData;
    try {
      const boundedRequest = new Request(req.url, {
        method: req.method,
        headers: req.headers,
        body: boundedBody,
      });
      formData = await boundedRequest.formData();
    } catch {
      return NextResponse.json({ error: "The upload form is invalid." }, { status: 400 });
    }
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No PDF file uploaded." }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "The uploaded PDF is empty." }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "PDF exceeds the 4 MiB upload limit." }, { status: 413 });
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "Only PDF files are supported." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const signature = new Uint8Array(arrayBuffer, 0, Math.min(5, arrayBuffer.byteLength));
    if (signature.length !== 5 || String.fromCharCode(...signature) !== "%PDF-") {
      return NextResponse.json({ error: "The uploaded file is not a valid PDF." }, { status: 400 });
    }
    const base64Pdf = Buffer.from(arrayBuffer).toString("base64");

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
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

    const parsed: unknown = JSON.parse(response.text || "{}");
    if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { transactions?: unknown }).transactions)) {
      throw new Error("Gemini returned an invalid transaction list.");
    }
    const parsedData = parsed as {
      bankName?: string;
      currency?: string;
      openingBalance?: string;
      closingBalance?: string;
      transactions: Record<string, string>[];
    };
    const txs = parsedData.transactions;

    const openingBal = parseNum(parsedData.openingBalance);
    const closingBal = parseNum(parsedData.closingBalance);
    const transactionDataComplete = txs.length > 0 && txs.every((tx) => {
      const debit = parseNum(tx.debit);
      const credit = parseNum(tx.credit);
      return parseNum(tx.balance) !== null && ((debit !== null) !== (credit !== null));
    });
    const balanceVerificationComplete =
      openingBal !== null && closingBal !== null && transactionDataComplete;
    let running = openingBal;
    let mismatchCount = 0;

    const reconciledTransactions = txs.map((tx: Record<string, string>, idx: number) => {
      const debit = parseNum(tx.debit) ?? 0;
      const credit = parseNum(tx.credit) ?? 0;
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
    if (balanceVerificationComplete && running !== null && closingBal !== null && Math.abs(running - closingBal) > 0.01) {
      closingMismatch = true;
    }

    return NextResponse.json({
      bankName: parsedData.bankName || "",
      currency: parsedData.currency || "",
      openingBalance: parsedData.openingBalance || "",
      closingBalance: parsedData.closingBalance || "",
      balanceVerificationComplete,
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
