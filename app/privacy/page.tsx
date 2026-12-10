import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="max-w-3xl mx-auto px-4 py-10 space-y-4 leading-relaxed text-slate-700">
      <h1 className="text-3xl font-bold text-slate-900">Privacy</h1>
      <p>The calculator runs in your browser. The numbers you enter are not sent to us unless you sign up for alerts.</p>
      <p>
        If you sign up for alerts we store your email address, the savings details you entered and (optionally) your current
        account, only to send you rate alerts. We never sell or share your details. Every email has an unsubscribe link, and
        unsubscribing stops all emails.
      </p>
      <p>
        We use privacy-friendly analytics to count page views, and we record clicks through to banks (without personal details)
        to understand which accounts people find useful.
      </p>
      <p>Questions or deletion requests: reply to any email from {SITE.name}.</p>
    </article>
  );
}
