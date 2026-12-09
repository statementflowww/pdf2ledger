import type { ReactNode } from "react";
import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";

export default function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 font-semibold text-slate-900">
            <FileSpreadsheet className="text-emerald-700" size={22} />
            PDF2Ledger
          </Link>
          <Link href="/app" className="text-sm font-medium text-emerald-800 hover:underline">
            Converter
          </Link>
        </header>
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
          <div className="prose prose-slate mt-7 max-w-none space-y-6 text-sm leading-7 text-slate-700">
            {children}
          </div>
        </article>
        <nav aria-label="Legal and contact pages" className="mt-6 flex justify-center gap-6 text-sm text-slate-600">
          <Link href="/privacy" className="hover:text-slate-900">Privacy</Link>
          <Link href="/terms" className="hover:text-slate-900">Terms</Link>
          <Link href="/contact" className="hover:text-slate-900">Contact</Link>
        </nav>
      </div>
    </main>
  );
}
