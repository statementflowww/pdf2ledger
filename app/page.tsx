"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import {
  FileSpreadsheet,
  ShieldCheck,
  Globe2,
  Table2,
  CheckCircle2,
  Check,
  Loader2,
  AlertCircle,
  Download,
  ChevronDown,
  ArrowRight,
  Sparkles,
} from "lucide-react";

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"] });

// Swap in your own Formspree form ID when you're ready.
const FORMSPREE_ENDPOINT = "https://formspree.io/f/mzegzona";

const MESSY = `FIRST NATIONAL BANK            Pg 1/3
Acct xxxx4471   STMT 31DEC-07JAN
DATE   DETAILS                  AMT    BAL
3112 ACME LTD INV1042 PMT RCVD  4200.00CR 6512.40
0201 AWS EMEA SARL LUX REF88213 184.17DR 6328.23
0401 STARBUCKS #2281 SEATTLE WA   12.60- 6315.63
0501 OFFICE DEPOT 0912       96.40
   6219.23
0701 ADOBE *SYSTEMS INC  54.99 6164.24
Continued on next page...`;

const HEAD = ["Date", "Description", "Category", "Debit", "Credit", "Balance"];
const ROWS = [
  ["2025-12-31", "ACME Ltd – Invoice 1042", "Income", "", "4,200.00", "6,512.40"],
  ["2026-01-02", "AWS EMEA", "Hosting", "184.17", "", "6,328.23"],
  ["2026-01-04", "Starbucks #2281", "Meals", "12.60", "", "6,315.63"],
  ["2026-01-05", "Office Depot", "Office supplies", "96.40", "", "6,219.23"],
  ["2026-01-07", "Adobe Systems", "Software", "54.99", "", "6,164.24"],
];

const BENEFITS = [
  {
    icon: ShieldCheck,
    title: "Zero Data Retention",
    text: "Files are processed in memory and wiped the moment your conversion finishes. Nothing is saved to disk, so there is nothing to leak.",
  },
  {
    icon: Globe2,
    title: "Scanned & Complex Layouts",
    text: "Handles scanned image PDFs, wrapped multi-line descriptions, single-column CR/DR amounts, and year-end date rollovers automatically.",
  },
  {
    icon: Table2,
    title: "Row-by-Row Balance Check",
    text: "Every row's running balance is mathematically verified against opening and closing totals—flagging discrepancies instead of exporting silent errors.",
  },
];

const FAQ = [
  {
    q: "Is my financial data safe?",
    a: "Your PDF is processed in memory and deleted as soon as the conversion finishes. We never write statements to disk, keep your transactions, or use them to train models.",
  },
  {
    q: "Does it work on scanned PDFs and messy bank formats?",
    a: "Yes. PDF2Ledger handles scanned image-based PDFs without a text layer, merges multi-line wrapped descriptions into single rows, separates single-column CR/DR debits and credits, and accurately resolves year-end date rollovers (Dec to Jan).",
  },
  {
    q: "How does it prevent silent math or parsing errors?",
    a: "We recompute the running balance row by row (`Opening + Credits - Debits`) and compare it against the printed balance and closing total. Any row that doesn't reconcile is explicitly flagged before you import into QuickBooks, Xero, or Excel.",
  },
];

export default function Page() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");

  function focusWaitlist() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => emailRef.current?.focus({ preventScroll: true }), 500);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus("loading");
    try {
      const res = await fetch(FORMSPREE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error("Request failed");
      setStatus("success");
      setEmail("");
    } catch {
      setStatus("error");
    }
  }

  function downloadCsv() {
    const csv = [HEAD, ...ROWS].map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "pdf2ledger-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const btn =
    "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60";

  return (
    <div className={`${sans.className} min-h-screen bg-white text-slate-700 antialiased`}>
      {/* Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <a href="#" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
              <FileSpreadsheet className="h-4.5 w-4.5" size={18} />
            </span>
            PDF2Ledger
          </a>
          <div className="flex items-center gap-3">
            <Link
              href="/app"
              className="hidden rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 sm:inline-flex"
            >
              Try Converter
            </Link>
            <button onClick={focusWaitlist} className={`${btn} !py-2`}>
              Join Waitlist
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-3xl px-5 pb-14 pt-16 text-center sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-emerald-800">
            <ShieldCheck size={15} />
            Privacy-First Bank Statement Converter
          </span>
          <h1 className="mt-6 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-6xl">
            Turn PDF Bank Statements into Clean Excel &amp; CSV in Seconds.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
            Built for bookkeepers and business owners. Handles scanned PDFs, CR/DR columns, and
            year-end rollovers with automated row-by-row balance verification—and zero data stored.
          </p>

          <div className="mx-auto mt-9 max-w-lg">
            {status === "success" ? (
              <div
                role="status"
                className="flex flex-col items-center justify-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-center font-medium text-emerald-900"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="shrink-0 text-emerald-700" size={22} />
                  <span>You&apos;re in! Early access is unlocked.</span>
                </div>
                <Link
                  href="/app"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Open PDF2Ledger Converter
                  <ArrowRight size={15} />
                </Link>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
                <label htmlFor="email" className="sr-only">
                  Email address
                </label>
                <input
                  id="email"
                  ref={emailRef}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/25"
                />
                <button type="submit" disabled={status === "loading"} className={`${btn} shrink-0`}>
                  {status === "loading" && <Loader2 className="animate-spin" size={16} />}
                  {status === "loading" ? "Joining..." : "Get Early Access"}
                </button>
              </form>
            )}
            {status === "error" && (
              <p role="alert" className="mt-3 flex items-center justify-center gap-2 text-sm text-red-600">
                <AlertCircle size={16} />
                We couldn&apos;t add you. Check your email address and try again.
              </p>
            )}
            {status !== "success" && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-slate-500">
                <span>Free 10 pages/month. No credit card required.</span>
                <Link
                  href="/app"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  <Sparkles size={14} />
                  Test live converter now
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Before / After */}
        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="grid items-stretch gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.45fr)]">
            <div className="flex flex-col">
              <p className="mb-3 text-sm font-medium text-slate-500">
                Before: messy PDF (year-end rollover, CR/DR, wrapped lines)
              </p>
              <div className="flex flex-1 items-center overflow-hidden rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
                <pre
                  className={`${mono.className} -rotate-1 overflow-x-auto whitespace-pre text-[11px] leading-5 text-slate-500`}
                >
                  {MESSY}
                </pre>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-700 text-white shadow-sm">
                <ArrowRight className="hidden lg:block" size={18} />
                <ChevronDown className="lg:hidden" size={18} />
              </span>
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-slate-500">After: verified &amp; ready to import</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 size={12} />
                    Balance Reconciled
                  </span>
                </div>
                <button
                  onClick={downloadCsv}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                >
                  <Download size={13} />
                  Download .CSV
                </button>
              </div>
              <div className="flex-1 overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                <table className="w-full min-w-[580px] text-left text-sm">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      {HEAD.map((h, i) => (
                        <th key={h} className={`px-3 py-2.5 font-semibold ${i > 2 ? "text-right" : ""}`}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className={`${mono.className} text-[12.5px]`}>
                    {ROWS.map((r) => (
                      <tr key={r[0] + r[1]} className="border-t border-slate-100">
                        {r.map((c, i) => (
                          <td
                            key={i}
                            className={`px-3 py-2.5 ${i > 2 ? "text-right tabular-nums" : ""} ${
                              i === 4 && c ? "font-medium text-emerald-700" : "text-slate-800"
                            }`}
                          >
                            {c || <span className="text-slate-300">–</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="mx-auto max-w-6xl px-5 pb-24">
          <div className="grid gap-10 md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="border-t-2 border-slate-900 pt-6">
                <Icon className="text-emerald-700" size={26} />
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 leading-relaxed text-slate-600">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-y border-slate-200 bg-slate-50 py-20">
          <div className="mx-auto max-w-4xl px-5">
            <h2 className="text-center text-3xl font-bold tracking-tight text-slate-900">
              Simple, transparent pricing
            </h2>
            <p className="mt-3 text-center text-slate-600">Start free. Upgrade when your statements pile up.</p>

            <div className="mt-12 grid gap-6 md:grid-cols-2">
              <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-8">
                <h3 className="text-lg font-semibold text-slate-900">Starter</h3>
                <p className="mt-3 text-4xl font-bold text-slate-900">Free</p>
                <ul className="mt-6 flex-1 space-y-3 text-slate-700">
                  {[
                    "10 pages/month",
                    "CSV & Excel export",
                    "Row-by-row balance check",
                    "Zero data retention",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check className="text-emerald-700" size={18} />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/app"
                  className="mt-8 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                >
                  Start converting free
                </Link>
              </div>

              <div className="relative flex flex-col rounded-2xl bg-emerald-900 p-8 text-emerald-50 shadow-xl">
                <span className="absolute right-6 top-6 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                  Most Popular
                </span>
                <h3 className="text-lg font-semibold text-white">Pro</h3>
                <p className="mt-3 text-4xl font-bold text-white">
                  $12<span className="text-base font-medium text-emerald-200">/month</span>
                </p>
                <ul className="mt-6 flex-1 space-y-3">
                  {[
                    "300 pages/month",
                    "Scanned PDF OCR + Excel/CSV",
                    "Bulk multi-statement upload",
                    "Priority processing",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check className="text-emerald-300" size={18} />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={focusWaitlist}
                  className="mt-8 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-900"
                >
                  Get Pro early access
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-2xl px-5 py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight text-slate-900">Questions, answered</h2>
          <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown
                    size={18}
                    className="shrink-0 text-slate-500 transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="mt-3 leading-relaxed text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FileSpreadsheet size={16} className="text-emerald-700" />
            PDF2Ledger
          </div>
          <nav className="flex gap-6">
            <a href="#" className="hover:text-slate-900">Privacy</a>
            <a href="#" className="hover:text-slate-900">Terms</a>
            <a href="#" className="hover:text-slate-900">Contact</a>
          </nav>
          <p>&copy; 2026 PDF2Ledger. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}