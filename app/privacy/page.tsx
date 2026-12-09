import type { Metadata } from "next";
import LegalLayout from "../legal-layout";

export const metadata: Metadata = {
  title: "Privacy | PDF2Ledger",
  description: "How PDF2Ledger handles statement uploads, conversion results, and form submissions.",
};

export default function PrivacyPage() {
  return (
    <LegalLayout title="Privacy">
      <p><strong>Effective date: December 9, 2026.</strong> This notice describes the current PDF2Ledger prototype.</p>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Statement uploads and conversion</h2>
        <p>
          When you convert a statement, the PDF is sent to the app server and then to Google Gemini through
          Google&apos;s API. The extracted rows are returned to your browser so you can review and export them.
          The application code does not intentionally save uploaded PDFs or conversion results in a database
          or file store. The file and extracted data are temporarily held in memory while the request is processed.
        </p>
        <p>
          Google processes the uploaded document and prompt under the terms and settings for the Gemini API
          account used by this service. Please review the{" "}
          <a className="text-emerald-800 underline" href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">
            Gemini API terms
          </a>{" "}
          before uploading sensitive information. Do not upload a statement unless you are authorized to share it.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Request metadata and rate limiting</h2>
        <p>
          The converter hashes the request IP address and uses the hash for a five-request-per-minute rate limit.
          In production, the hash and a one-minute counter are sent to the configured Upstash Redis service; the
          raw IP is not sent to Redis. In local development without Redis credentials, the hash is held in memory
          for the rate-limit window. The hosting platform may process request metadata and maintain operational
          logs under its own policies. The deployed service currently uses Vercel; see its{" "}
          <a className="text-emerald-800 underline" href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noreferrer">
            Privacy Notice
          </a>.
          {" "}See also{" "}
          <a className="text-emerald-800 underline" href="https://upstash.com/trust/privacy.pdf" target="_blank" rel="noreferrer">
            Upstash&apos;s privacy information
          </a>.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Waitlist and contact forms</h2>
        <p>
          If you submit the waitlist form, your email address is sent directly from your browser to the configured
          Formspree endpoint. If you send a contact request, your name, email address, and message are sent there.
          Formspree and the account owner may process and retain submissions to route and respond to them. Do not
          include bank details or other sensitive information in these forms. See{" "}
          <a className="text-emerald-800 underline" href="https://formspree.io/legal/privacy-policy" target="_blank" rel="noreferrer">
            Formspree&apos;s privacy policy
          </a>.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-900">Exports, tracking, and your choices</h2>
        <p>
          CSV and XLSX files are created in your browser after conversion. The current codebase does not include
          user accounts, subscription billing, or product analytics. To avoid sending a statement to Google,
          do not use the converter. For questions about a form submission, use the contact page and identify
          the submission you want us to review.
        </p>
      </section>

      <p className="text-xs text-slate-500">
        This page describes the current implementation and service providers; review it whenever deployment,
        storage, analytics, or provider settings change.
      </p>
    </LegalLayout>
  );
}
