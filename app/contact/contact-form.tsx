"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

const FORMSPREE_ENDPOINT = "https://formspree.io/f/mzegzona";

export default function ContactForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;

    setStatus("sending");
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
      });
      if (!response.ok) throw new Error("Contact form submission failed");
      form.reset();
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <label className="block">
        <span className="mb-1 block font-medium text-slate-800">Name</span>
        <input name="name" type="text" autoComplete="name" required maxLength={100} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/25" />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium text-slate-800">Email</span>
        <input name="email" type="email" autoComplete="email" required maxLength={254} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/25" />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium text-slate-800">Message</span>
        <textarea name="message" required rows={6} maxLength={3000} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/25" />
      </label>
      <p className="text-xs leading-relaxed text-slate-500">
        Do not include bank statements, account numbers, passwords, or other sensitive information. Your name,
        email, and message are sent to Formspree. See our <a href="/privacy" className="text-emerald-800 underline">Privacy page</a>.
      </p>
      {status === "sent" && <p role="status" className="flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 size={17} />Message sent. Thank you.</p>}
      {status === "error" && <p role="alert" className="flex items-center gap-2 text-sm text-red-700"><AlertCircle size={17} />Message could not be sent. Please try again later.</p>}
      <button type="submit" disabled={status === "sending"} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">
        {status === "sending" && <Loader2 className="animate-spin" size={17} />}
        {status === "sending" ? "Sending..." : "Send message"}
      </button>
    </form>
  );
}
