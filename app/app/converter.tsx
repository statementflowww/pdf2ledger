"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  ShieldAlert,
  Trash2,
} from "lucide-react";

type Transaction = {
  date: string;
  description: string;
  category: string;
  debit: string;
  credit: string;
  balance: string;
  balanceMismatch: boolean;
};

type ConversionResult = {
  bankName: string;
  currency: string;
  openingBalance: string;
  closingBalance: string;
  balanceVerificationComplete: boolean;
  mismatchCount: number;
  closingMismatch: boolean;
  transactions: Transaction[];
};

const HEADERS = ["Date", "Description", "Category", "Debit", "Credit", "Balance"];
const MAX_FILE_BYTES = 4 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseConversionResult(value: unknown): ConversionResult | null {
  if (!isRecord(value) || !Array.isArray(value.transactions)) return null;

  const transactions: Transaction[] = [];
  for (const item of value.transactions) {
    if (!isRecord(item)) return null;
    const { date, description, category, debit, credit, balance, balanceMismatch } = item;
    if (
      typeof date !== "string" ||
      typeof description !== "string" ||
      typeof category !== "string" ||
      typeof debit !== "string" ||
      typeof credit !== "string" ||
      typeof balance !== "string" ||
      typeof balanceMismatch !== "boolean"
    ) {
      return null;
    }

    transactions.push({
      date,
      description,
      category,
      debit,
      credit,
      balance,
      balanceMismatch,
    });
  }

  if (
    typeof value.mismatchCount !== "number" ||
    !Number.isFinite(value.mismatchCount) ||
    typeof value.closingMismatch !== "boolean" ||
    typeof value.balanceVerificationComplete !== "boolean"
  ) {
    return null;
  }

  return {
    bankName: typeof value.bankName === "string" ? value.bankName : "",
    currency: typeof value.currency === "string" ? value.currency : "",
    openingBalance: typeof value.openingBalance === "string" ? value.openingBalance : "",
    closingBalance: typeof value.closingBalance === "string" ? value.closingBalance : "",
    balanceVerificationComplete: value.balanceVerificationComplete,
    mismatchCount: value.mismatchCount,
    closingMismatch: value.closingMismatch,
    transactions,
  };
}

function getRows(result: ConversionResult) {
  return result.transactions.map((transaction) => [
    transaction.date,
    transaction.description,
    transaction.category,
    transaction.debit,
    transaction.credit,
    transaction.balance,
  ]);
}

function csvCell(value: string) {
  // Neutralize spreadsheet formulas, but leave plain negative numbers (e.g. overdrawn balances) as numbers.
  const isPlainNumber = /^-?\d+(?:\.\d+)?$/.test(value);
  const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) && !isPlainNumber ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export default function Converter() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!nextFile) return;

    setResult(null);
    setError("");
    if (nextFile.type !== "application/pdf" && !nextFile.name.toLowerCase().endsWith(".pdf")) {
      setFile(null);
      setError("Please choose a PDF file.");
      return;
    }
    if (nextFile.size === 0) {
      setFile(null);
      setError("The selected file is empty.");
      return;
    }
    if (nextFile.size > MAX_FILE_BYTES) {
      setFile(null);
      setError("PDFs must be 4 MiB or smaller.");
      return;
    }

    setFile(nextFile);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || isSubmitting) return;

    setError("");
    setResult(null);
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/convert", { method: "POST", body: formData });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The server returned an invalid response. Please try again.");
      }

      if (!response.ok) {
        const message =
          isRecord(payload) && typeof payload.error === "string"
            ? payload.error
            : `Conversion failed (${response.status}). Please try again.`;
        throw new Error(message);
      }

      const converted = parseConversionResult(payload);
      if (!converted) {
        throw new Error("The server returned incomplete conversion data. Please try again.");
      }
      setResult(converted);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Conversion failed due to an unexpected error. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function downloadCsv() {
    if (!result) return;
    const rows = [HEADERS, ...getRows(result)];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${getFileBaseName(file?.name)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadXlsx() {
    if (!result) return;
    const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...getRows(result)]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Transactions");
    XLSX.writeFile(workbook, `${getFileBaseName(file?.name)}.xlsx`);
  }

  const balanceDataComplete = Boolean(result?.balanceVerificationComplete);
  const hasBalanceMismatch = Boolean(result && (result.mismatchCount > 0 || result.closingMismatch));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 font-semibold text-slate-900">
            <FileSpreadsheet className="text-emerald-700" size={22} />
            PDF2Ledger
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white hover:text-slate-900"
          >
            <ArrowLeft size={16} />
            Home
          </Link>
        </header>

        <section className="mx-auto max-w-3xl">
          <div className="mb-8 text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800">
              <FileSpreadsheet size={16} />
              PDF statement converter
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Convert a bank statement
            </h1>
            <p className="mt-3 text-slate-600">
              Upload one PDF to extract transactions, review balances, and export your results.
            </p>
          </div>

          <form onSubmit={onSubmit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <label
              htmlFor="statement"
              className="flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center transition-colors hover:border-emerald-600 hover:bg-emerald-50/40 focus-within:ring-2 focus-within:ring-emerald-700"
            >
              <FileUp className="mb-3 text-emerald-700" size={30} />
              <span className="font-semibold text-slate-900">Choose a bank statement PDF</span>
              <span className="mt-1 text-sm text-slate-500">PDF files up to 4 MiB</span>
              <input
                id="statement"
                type="file"
                accept="application/pdf,.pdf"
                onChange={onFileChange}
                className="sr-only"
                aria-describedby="file-guidance"
              />
            </label>

            <p id="file-guidance" className="mt-3 text-xs leading-relaxed text-slate-500">
              Your PDF is sent to this app&apos;s server and then to Google Gemini for extraction. PDF2Ledger
              does not intentionally save a copy; Google&apos;s data-handling terms apply. Only upload files if
              you accept those terms. Conversion requests are limited to 5 per minute per IP address.
            </p>

            {file && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileSpreadsheet className="shrink-0 text-emerald-700" size={20} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{file.name}</p>
                    <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFile(null);
                    setResult(null);
                    setError("");
                  }}
                  aria-label="Remove selected PDF"
                  className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
                <AlertCircle className="mt-0.5 shrink-0" size={17} />
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!file || isSubmitting}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : <FileSpreadsheet size={18} />}
              {isSubmitting ? "Converting statement..." : "Convert PDF"}
            </button>
            <p className="mt-3 text-center text-xs text-slate-500" aria-live="polite">
              {isSubmitting ? "This can take a little while for scanned or long statements." : "Review the extracted rows before using them."}
            </p>
          </form>

          {result && (
            <section aria-labelledby="results-heading" className="mt-8 rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div>
                  <h2 id="results-heading" className="text-xl font-semibold text-slate-900">
                    Conversion results
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {result.bankName || "Bank statement"}
                    {result.currency ? ` · ${result.currency}` : ""}
                    {" · "}
                    {result.transactions.length} transaction{result.transactions.length === 1 ? "" : "s"}
                  </p>
                </div>
                {result.transactions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={downloadCsv}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download size={16} />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={downloadXlsx}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <Download size={16} />
                      Excel
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 border-b border-slate-200 p-5 sm:grid-cols-3 sm:p-6">
                <BalanceCard label="Opening balance" value={result.openingBalance} />
                <BalanceCard label="Closing balance" value={result.closingBalance} />
                <div
                  className={`rounded-lg p-4 ${
                    hasBalanceMismatch
                      ? "bg-amber-50 text-amber-900"
                      : balanceDataComplete
                        ? "bg-emerald-50 text-emerald-900"
                        : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <p className="text-xs font-medium uppercase tracking-wide opacity-75">Balance review</p>
                  <p className="mt-1 flex items-center gap-2 font-semibold">
                    {hasBalanceMismatch ? <ShieldAlert size={17} /> : <CheckCircle2 size={17} />}
                    {hasBalanceMismatch
                      ? `${result.mismatchCount + Number(result.closingMismatch)} discrepancy found`
                      : balanceDataComplete
                        ? "Balances reconcile"
                        : "Some balances are missing"}
                  </p>
                </div>
              </div>

              {result.transactions.length === 0 ? (
                <p className="p-6 text-sm text-slate-600">No transactions were found in this PDF.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        {HEADERS.map((header, index) => (
                          <th key={header} scope="col" className={`px-4 py-3 font-semibold ${index > 2 ? "text-right" : ""}`}>
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.transactions.map((transaction, index) => (
                        <tr
                          key={`${transaction.date}-${index}`}
                          className={`border-t border-slate-100 ${
                            transaction.balanceMismatch ? "bg-amber-50" : ""
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3">{transaction.date}</td>
                          <td className="max-w-xs px-4 py-3">{transaction.description}</td>
                          <td className="px-4 py-3">{transaction.category}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{transaction.debit}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{transaction.credit}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              {transaction.balanceMismatch && <AlertCircle className="text-amber-700" size={15} />}
                              {transaction.balance}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {hasBalanceMismatch && (
                <p role="status" className="border-t border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
                  One or more running balances do not reconcile. Review the highlighted rows and compare with the original statement.
                </p>
              )}
              {!hasBalanceMismatch && !balanceDataComplete && result.transactions.length > 0 && (
                <p role="status" className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-600">
                  Balance verification is incomplete because the statement is missing an opening balance, closing balance, transaction amount, or row balance.
                </p>
              )}
            </section>
          )}
        </section>
      </div>
    </main>
  );
}

function BalanceCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-100 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-semibold text-slate-900">{value || "Not found"}</p>
    </div>
  );
}

function formatFileSize(size: number) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileBaseName(fileName?: string) {
  const baseName = fileName?.replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, "_");
  return baseName || "statement";
}
