import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { checkConversionRateLimit, checkDailyConversionBudget } from "../../lib/rate-limit";

// Leave time for request parsing and response serialization after Gemini calls.
export const maxDuration = 60;
const GEMINI_REQUEST_TIMEOUT_MS = 15_000;

// Set GEMINI_MODEL in Vercel to switch models without a code change.
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODEL =
  process.env.GEMINI_FALLBACK_MODEL?.trim() ||
  (GEMINI_MODEL === "gemini-3.8-flash" ? "gemini-3.5-flash-lite" : "gemini-3.8-flash");

async function generateWithFallback(
  ai: GoogleGenAI,
  request: Parameters<typeof ai.models.generateContent>[0]
) {
  try {
    return await ai.models.generateContent(request);
  } catch (error) {
    // Gemini can temporarily reject requests during demand spikes. Give the
    // primary model one brief retry, then use an optional configured fallback.
    if (!isTemporaryGeminiFailure(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    try {
      return await ai.models.generateContent(request);
    } catch (retryError) {
      if (!isTemporaryGeminiFailure(retryError) || !GEMINI_FALLBACK_MODEL || GEMINI_FALLBACK_MODEL === GEMINI_MODEL) {
        throw retryError;
      }
      return ai.models.generateContent({ ...request, model: GEMINI_FALLBACK_MODEL });
    }
  }
}

class ConversionOutputError extends Error {
  constructor(message = "Gemini returned an invalid transaction list.") {
    super(message);
    this.name = "ConversionOutputError";
  }
}

function getUpstreamStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

function isTemporaryGeminiFailure(error: unknown) {
  const name = (error as { name?: unknown } | null)?.name;
  const status = getUpstreamStatus(error);
  return (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 529 ||
    name === "RequestTimeoutError" ||
    name === "APIConnectionTimeoutError"
  );
}

// Never log statement content. JSON.parse errors can quote model output, so only
// upstream API error messages (which describe the service, not the PDF) are logged.
function logConversionError(error: unknown) {
  const status = getUpstreamStatus(error);
  console.error("PDF conversion failed", {
    name: error instanceof Error ? error.name : "UnknownError",
    status,
    detail: status !== null && error instanceof Error ? error.message.slice(0, 300) : undefined,
  });
}

function describeFailure(error: unknown): { message: string; status: number } {
  if (error instanceof ConversionOutputError || error instanceof SyntaxError) {
    return {
      message: "We couldn't read transactions from this PDF. Please check that it is a bank statement and try again.",
      status: 422,
    };
  }
  if (getUpstreamStatus(error) !== null || isTemporaryGeminiFailure(error)) {
    return {
      message: "The conversion service is temporarily unavailable. Please try again in a few minutes.",
      status: 503,
    };
  }
  return { message: "Something went wrong on our side. Please try again.", status: 500 };
}

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024;
function getClientIp(req: NextRequest) {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

// Parses statement amounts such as "1,234.50", "-50.00", "(500.00)", "500.00-" or "75.10 DR".
// Parentheses, a leading/trailing minus and a DR suffix all mean a negative number.
function parseNum(val?: string) {
  if (!val?.trim()) return null;
  const raw = val.trim();
  if (/\d\s*-\s*\d/.test(raw)) return null;
  const negative =
    /^\(.*\)$/.test(raw) || /(^|[^\d.])-\s*[\d.]/.test(raw) || /\d\s*-$/.test(raw) || /\bDR\b/i.test(raw);
  const unsigned = raw.replace(/[^0-9.]/g, "");
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(unsigned)) return null;
  const num = Number(unsigned);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

// Normalizes an amount string while keeping the decimals it was printed with (so JPY and KWD stay correct).
// debit/credit are always positive; balances keep their sign. Unparseable text is returned unchanged.
function formatNum(val: string | undefined, absolute = false) {
  const num = parseNum(val);
  if (num === null) return val ?? "";
  const decimals = (val ?? "").replace(/,/g, "").match(/\.(\d+)/)?.[1].length ?? 0;
  return (absolute ? Math.abs(num) : num).toFixed(decimals);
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: GEMINI_REQUEST_TIMEOUT_MS,
        // The route controls retries so SDK defaults cannot exceed Vercel's deadline.
        retryOptions: { attempts: 1 },
      },
    });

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

    // Global daily cap, checked only after the upload is validated so it counts real Gemini calls.
    const budget = await checkDailyConversionBudget();
    if (budget.unavailable) {
      return NextResponse.json(
        { error: "Conversion limits are unavailable. Please try again later." },
        { status: 503 }
      );
    }
    if (!budget.allowed) {
      return NextResponse.json(
        { error: "We've reached today's conversion capacity. Please try again tomorrow." },
        { status: 503, headers: { "Retry-After": String(budget.retryAfter ?? 3600) } }
      );
    }
    const base64Pdf = Buffer.from(arrayBuffer).toString("base64");

    const response = await generateWithFallback(ai, {
      model: GEMINI_MODEL,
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
4. Running Balance: Extract the printed "balance" for each row as a plain number string (e.g. "6512.40"), or "" if not shown. If a balance is overdrawn (shown as (500.00), 500.00-, or with DR), output it with a leading minus sign (e.g. "-500.00"). Also extract statement "openingBalance" and "closingBalance" from the summary/header if present.
5. Assign a concise accounting Category (Income, Software, Hosting, Meals, Office supplies, Transfer, Utilities, Fee, etc.).
6. Ignore headers, footers, page numbers, and summary lines.
7. Order: Return rows oldest first. If the statement lists newest first, reverse the order of the rows but keep each row's own printed balance unchanged.`,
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

    // A truncated response means the statement was too long for one pass; the JSON would be cut off.
    if (String(response.candidates?.[0]?.finishReason) === "MAX_TOKENS") {
      return NextResponse.json(
        { error: "This statement is too long to convert in one go. Try splitting it into smaller PDFs." },
        { status: 422 }
      );
    }

    const parsed: unknown = JSON.parse(response.text || "{}");
    if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { transactions?: unknown }).transactions)) {
      throw new ConversionOutputError();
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
      const debit = Math.abs(parseNum(tx.debit) ?? 0);
      const credit = Math.abs(parseNum(tx.credit) ?? 0);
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
        debit: formatNum(tx.debit, true),
        credit: formatNum(tx.credit, true),
        balance: formatNum(tx.balance),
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
    logConversionError(error);
    const failure = describeFailure(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
