import type { Metadata } from "next";
import LegalLayout from "../legal-layout";

export const metadata: Metadata = {
  title: "Terms | PDF2Ledger",
  description: "Terms for using the PDF2Ledger statement conversion prototype.",
};

export default function TermsPage() {
  return (
    <LegalLayout title="Terms of Use">
      <p><strong>Effective date: December 9, 2026.</strong> These terms apply to the current PDF2Ledger prototype.</p>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">What the service provides</h2>
        <p>
          PDF2Ledger accepts one PDF bank statement per conversion request, up to 4 MiB, and returns extracted
          transaction rows for review and CSV or XLSX export. The current prototype has no user accounts,
          subscriptions, monthly page quotas, bulk uploads, or paid plans. The conversion endpoint applies a
          short-lived limit of five requests per minute per IP address. Production rate limiting requires the
          configured shared Upstash Redis service. This is an abuse-control measure, not an account-level or
          monthly quota.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Your documents and results</h2>
        <p>
          You must have the right to submit each document. Uploaded PDFs are sent to Google Gemini for processing.
          Do not upload information you are not authorized to share or that you do not want processed by that
          provider. See the <a className="text-emerald-800 underline" href="/privacy">Privacy page</a> and the{" "}
          <a className="text-emerald-800 underline" href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">
            Gemini API terms
          </a>.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Accuracy and review</h2>
        <p>
          Automated extraction can omit, misread, duplicate, or misclassify transactions. Balance checks can also
          be incomplete when the statement does not provide the required balances and amounts. Always compare the
          output with the original statement before relying on it, importing it into accounting software, or making
          financial decisions. PDF2Ledger does not provide accounting, tax, legal, or financial advice.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Acceptable use and availability</h2>
        <p>
          Do not use the service to upload documents unlawfully, interfere with the service, or evade its request
          limits. The prototype is provided as-is and may change or become unavailable. To the extent allowed by
          applicable law, PDF2Ledger makes no guarantee that extraction will be complete, accurate, or available
          without interruption.
        </p>
      </section>

      <p>
        Questions about these terms? Use the <a className="text-emerald-800 underline" href="/contact">contact page</a>.
      </p>
    </LegalLayout>
  );
}
