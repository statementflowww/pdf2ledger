# PDF2Ledger

PDF2Ledger extracts transactions from a bank statement PDF and lets the user review the rows and export CSV or XLSX.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY`.
3. Run `npm run dev` and open `http://localhost:3000`.

The converter accepts one PDF at a time, up to 4 MiB. It sends the document to Google Gemini for extraction; see the in-app Privacy and Terms pages before uploading sensitive files.

Set `GEMINI_MODEL` to select the primary Gemini model. Each Gemini request has a 15-second timeout, and the API retries the primary model once after a short delay to avoid exceeding Vercel's function deadline. You can also set `GEMINI_FALLBACK_MODEL` (for example, `gemini-3.8-flash`) to try a second model after a temporary 503 or timeout. Add both variables in the Vercel project's environment settings, then redeploy. A fallback model may have different availability and pricing.

## Production rate limiting

Production requires a shared Upstash Redis REST database. Set these environment variables in the deployment environment:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

The API uses an atomic Redis script to limit conversion requests to five per IP address in a 60-second window. It hashes the IP before using it as a Redis key. If either variable is missing or Redis cannot be reached, production conversion requests fail closed with HTTP 503. Local development without these variables uses a process-local fallback limiter.

Create an Upstash Redis database and use its HTTPS REST URL and token. Do not commit `.env.local` or production secrets.

## Current product scope

The prototype has no sign-in, subscriptions, monthly page quotas, bulk upload, or paid plans. The landing page describes the features currently present in the converter.

The waitlist and contact forms submit directly to the configured Formspree endpoint in `app/page.tsx` and `app/contact/page.tsx`. Confirm that the endpoint is connected to the intended Formspree account before using those forms publicly.
