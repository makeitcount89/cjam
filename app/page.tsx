import Link from "next/link";
import Calculator, { type LiteProduct } from "@/components/Calculator";
import { HEADLINE_PROFILE, rank } from "@/lib/calc";
import { dataStatus, listProducts, recentChanges } from "@/lib/db";
import { date, money, pct } from "@/lib/format";
import { SITE } from "@/lib/site";

export const revalidate = 3600;

const FAQ = [
  {
    q: "Where does the rate data come from?",
    a: "Every Australian bank must publish its products and rates through a public API under the Consumer Data Right (open banking). We download it from every bank, every day, so rates are as current as the banks' own data.",
  },
  {
    q: "Why is the highest advertised rate not always at the top?",
    a: "Headline rates usually need conditions, like depositing a set amount or growing your balance every month, and welcome rates only last a few months. We work out what you'd actually earn over 12 months on your own numbers, so an account with a lower headline rate can come out ahead.",
  },
  {
    q: "How do bonus conditions affect my interest?",
    a: "Tell us how much you deposit, how many card purchases you make and whether you withdraw. If you'd miss a bonus condition we only count the base rate, and show you exactly which condition you'd miss.",
  },
  {
    q: "Is this financial advice?",
    a: "No. This is general, factual information to help you compare. It doesn't consider your personal circumstances. Always check the bank's terms before you open an account.",
  },
];

export default async function Home() {
  const [products, status, changes] = await Promise.all([listProducts(), dataStatus(), recentChanges(6)]);
  const lite: LiteProduct[] = products.map(({ description: _d, ...p }) => p);
  const banks = new Set(products.map((p) => p.bankId)).size;
  const top = rank(products, HEADLINE_PROFILE).slice(0, 10);
  const byId = new Map(products.map((p) => [p.id, p]));

  return (
    <>
      <section className="bg-gradient-to-b from-brand-50 to-slate-50 border-b border-brand-100">
        <div className="max-w-6xl mx-auto px-4 pt-10 pb-8">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
            Which savings account pays <span className="text-brand-700">you</span> the most?
          </h1>
          <p className="mt-3 text-lg text-slate-600 max-w-2xl">
            We read the official rate data from {banks}+ Australian banks every day, then work out what you&apos;d really earn
            on your balance, deposits and habits. Bonus conditions and welcome rates included.
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            <span>✓ {products.length} accounts from {banks} banks</span>
            <span>✓ Updated {date(status.updatedAt)}</span>
            <span>✓ Ranked by your earnings, never by commission</span>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 py-8">
        <Calculator products={lite} />

        <section className="mt-16">
          <h2 className="text-2xl font-bold">Highest savings rates in Australia today</h2>
          <p className="text-slate-600 mt-1 text-sm">
            For a {money(HEADLINE_PROFILE.balance)} balance with {money(HEADLINE_PROFILE.monthlyDeposit)} added each month and
            all bonus conditions met. Use the calculator above for your own numbers.
          </p>
          <div className="mt-4 overflow-x-auto bg-white rounded-2xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3 font-medium">Account</th>
                  <th className="px-4 py-3 font-medium text-right">Rate now</th>
                  <th className="px-4 py-3 font-medium text-right">Ongoing</th>
                  <th className="px-4 py-3 font-medium text-right">12-month interest</th>
                </tr>
              </thead>
              <tbody>
                {top.map((r) => {
                  const p = byId.get(r.id)!;
                  return (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <Link className="font-medium hover:underline" href={`/accounts/${p.bankSlug}/${p.slug}`}>{p.name}</Link>
                        <div className="text-slate-500">{p.bank}</div>
                      </td>
                      <td className="px-4 py-3 text-right num">{pct(r.firstRate)}</td>
                      <td className="px-4 py-3 text-right num">{pct(r.ongoingRate)}</td>
                      <td className="px-4 py-3 text-right num font-semibold text-brand-700">{money(r.interest)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {changes.length > 0 && (
          <section className="mt-12">
            <div className="flex items-baseline justify-between">
              <h2 className="text-2xl font-bold">Latest rate changes</h2>
              <Link href="/changes" className="text-sm text-brand-700 hover:underline">All changes →</Link>
            </div>
            <ul className="mt-4 grid sm:grid-cols-2 gap-3">
              {changes.map((c) => c.product && (
                <li key={c.id} className="bg-white rounded-xl border border-slate-200 p-4 text-sm">
                  <Link href={`/accounts/${c.product.bankSlug}/${c.product.slug}`} className="font-medium hover:underline">
                    {c.product.bank} {c.product.name}
                  </Link>
                  <p className="text-slate-600 num">
                    {pct(c.oldOngoing)} → <b className={(c.newOngoing ?? 0) >= (c.oldOngoing ?? 0) ? "text-brand-700" : "text-rose-600"}>{pct(c.newOngoing)}</b>
                    <span className="text-slate-400"> · {date(c.detectedAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-12 grid md:grid-cols-2 gap-4">
          {FAQ.map((f) => (
            <div key={f.q} className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold">{f.q}</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{f.a}</p>
            </div>
          ))}
        </section>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          }),
        }}
      />
      <span className="sr-only">{SITE.name}</span>
    </>
  );
}
