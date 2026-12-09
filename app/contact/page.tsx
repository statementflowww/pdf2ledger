import type { Metadata } from "next";
import LegalLayout from "../legal-layout";
import ContactForm from "./contact-form";

export const metadata: Metadata = {
  title: "Contact | PDF2Ledger",
  description: "Contact the PDF2Ledger site owner with a question or issue report.",
};

export default function ContactPage() {
  return (
    <LegalLayout title="Contact">
      <p>Send a question or report a problem with PDF2Ledger. Your message is sent to the configured Formspree form so it can be routed to the site owner.</p>
      <ContactForm />
    </LegalLayout>
  );
}
