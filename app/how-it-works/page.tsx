import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "How it works", description: `How ${SITE.name} collects rates and calculates what you'd earn.` };

export default function HowItWorks() {
  return (
    <article className="max-w-3xl mx-auto px-4 py-10 space-y-6 leading-relaxed text-slate-700">
      <h1 className="text-3xl font-bold text-slate-900">How it works</h1>
      <section>
        <h2 className="text-xl font-semibold text-slate-900">1. Official data from every bank, every day</h2>
        <p className="mt-2">
          Under the Consumer Data Right, Australian banks must publish their products, interest rates, conditions and eligibility
          through a public API. Each morning we download the savings accounts of every bank listed on the government&apos;s CDR
          register. If a bank&apos;s API is down, we keep its last known data and try again the next day.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-slate-900">2. Making sense of messy data</h2>
        <p className="mt-2">
          Banks publish rate numbers in a standard format, but the details that matter — what you must do to get the bonus,
          whether a welcome rate replaces or adds to the base rate, who can open the account — are often free text. We interpret
          them with a combination of rules and AI, then apply strict safeguards:
        </p>
        <ul className="list-disc pl-6 mt-2 space-y-1">
          <li>Rate numbers and balance bands always come straight from the bank. AI never supplies a rate.</li>
          <li>Rates only for selected customers, competition winners, staff or paid plans are left out.</li>
          <li>Obviously wrong numbers (for example a bank publishing 225% instead of 2.25%) are ignored and flagged.</li>
          <li>When the data is ambiguous we use the lower outcome, so we don&apos;t overstate what you&apos;ll earn.</li>
          <li>Every account page lists anything we left out and why.</li>
        </ul>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-slate-900">3. Calculating your interest</h2>
        <p className="mt-2">For each account we simulate the next 12 months on your numbers:</p>
        <ul className="list-disc pl-6 mt-2 space-y-1">
          <li>Interest is calculated monthly and added to your balance; your monthly deposit is added at the end of each month.</li>
          <li>Bonus interest only counts if your deposits, card purchases and withdrawals meet every condition.</li>
          <li>Welcome rates only count for their stated period, and only if you choose to include new-customer offers.</li>
          <li>Where a bank has balance bands, each rate is applied to the part of your balance in that band.</li>
          <li>Accounts you can&apos;t open (wrong age, business-only, restricted membership) are left out.</li>
        </ul>
        <p className="mt-2">
          Real results will differ slightly: banks calculate interest daily, rates change, and some apply a band&apos;s rate to
          your whole balance. Treat the numbers as a fair like-for-like comparison, not a guarantee.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-slate-900">4. How we make money</h2>
        <p className="mt-2">
          {SITE.name} is free. Some banks may pay us a commission when you open an account after clicking through. Results are
          always ranked purely by how much you&apos;d earn, and accounts with no commission are shown just the same.
        </p>
      </section>
      <section className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
        General information only, not financial advice. We don&apos;t consider your objectives, financial situation or needs, and we
        don&apos;t cover every product available. Check the bank&apos;s terms and conditions before deciding.
      </section>
    </article>
  );
}
