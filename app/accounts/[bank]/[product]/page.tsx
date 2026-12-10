import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BankLogo from "@/components/BankLogo";
import RateHistory from "@/components/RateHistory";
import ReportForm from "@/components/ReportForm";
import { headlineRates } from "@/lib/calc";
import { getHistory, getProduct, recentChanges } from "@/lib/db";
import { band, date, money, pct } from "@/lib/format";
import { SITE } from "@/lib/site";
import type { ProductCard } from "@/lib/types";

export const revalidate = 3600;
export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ bank: string; product: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { bank, product } = await params;
  const p = await getProduct(bank, product);
  if (!p) return { title: "Account not found" };
  const h = headlineRates(p.model);
  return {
    title: `${p.bank} ${p.name}: ${pct(h.maxRate)} rate, conditions & history`,
    description: `${p.bank} ${p.name} pays up to ${pct(h.maxRate)} p.a. (${pct(h.baseRate)} base). See the bonus conditions, who can open it and how much you'd earn, from the bank's official data.`,
    alternates: { canonical: `/accounts/${bank}/${product}` },
  };
}

const KIND_LABEL = { base: "Base rate", bonus: "Bonus rate", intro: "Welcome rate" } as const;

function conditionList(p: ProductCard): string[] {
  const c = p.model.conditions;
  const out: string[] = [];
  if (c.monthlyDepositMin) out.push(`Deposit at least ${money(c.monthlyDepositMin)} each month`);
  if (c.balanceGrowthMin) out.push(c.balanceGrowthMin <= 1 ? "Grow your balance each month (excluding interest)" : `Grow your balance by at least ${money(c.balanceGrowthMin)} each month (excluding interest)`);
  if (c.cardPurchasesMin) out.push(`Make at least ${c.cardPurchasesMin} card purchases each month`);
  if (c.noWithdrawals) out.push("Make no withdrawals during the month");
  return [...out, ...c.other];
}

export default async function AccountPage({ params }: Params) {
  const { bank, product } = await params;
  const p = await getProduct(bank, product);
  if (!p) notFound();
  const [history, changes] = await Promise.all([getHistory(p.id), recentChanges(10, p.id)]);
  const m = p.model;
  const h = headlineRates(m);
  const conds = conditionList(p);
  const hasBonus = m.components.some((c) => c.kind === "bonus");
  const e = m.eligibility;
  const who = [
    e.business ? "Businesses and organisations" : "Individuals",
    e.ageMin !== null && e.ageMax !== null ? `aged ${e.ageMin}–${e.ageMax}` : e.ageMin !== null ? `aged ${e.ageMin}+` : e.ageMax !== null ? `aged up to ${e.ageMax}` : null,
  ].filter(Boolean).join(", ");

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <nav className="text-sm text-slate-500">
        <Link href="/" className="hover:underline">Compare</Link> /{" "}
        <Link href={`/banks/${p.bankSlug}`} className="hover:underline">{p.bank}</Link>
      </nav>

      <header className="flex gap-4 items-start">
        <BankLogo src={p.logo} name={p.bank} size={64} />
        <div>
          <p className="text-slate-500">{p.bank}</p>
          <h1 className="text-2xl sm:text-3xl font-bold">{p.name}</h1>
          {(m.summary || p.description) && <p className="mt-2 text-slate-700 max-w-2xl">{m.summary || p.description}</p>}
        </div>
      </header>

      <section className="grid grid-cols-3 gap-3">
        {[
          ["Max rate", h.maxRate, "with all conditions and welcome rate"],
          ["Ongoing rate", h.ongoingRate, hasBonus ? "with bonus conditions met" : "after any welcome rate"],
          ["Base rate", h.baseRate, "if conditions aren't met"],
        ].map(([label, v, sub]) => (
          <div key={label as string} className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs sm:text-sm text-slate-500">{label as string}</p>
            <p className="text-xl sm:text-3xl font-bold text-brand-700 num">{pct(v as number)}</p>
            <p className="text-xs text-slate-500 mt-1">{sub as string}</p>
          </div>
        ))}
      </section>
      <p className="text-xs text-slate-500 -mt-3">Rates shown for a {money(10000)} balance. p.a. = per year, variable unless stated.</p>

      <div className="flex flex-wrap gap-3">
        <a href={`/go/${encodeURIComponent(p.id)}`} target="_blank" rel="sponsored nofollow noopener" className="rounded-xl bg-brand-700 text-white px-5 py-3 font-medium hover:bg-brand-800">
          Go to {p.bank} ↗
        </a>
        <Link href={`/?cur=${encodeURIComponent(p.id)}`} className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-medium hover:bg-slate-50">
          Compare against other accounts
        </Link>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="font-semibold text-lg">Interest rates</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-slate-500">
            <tr><th className="py-2 font-medium">Type</th><th className="py-2 font-medium">Balance</th><th className="py-2 font-medium text-right">Rate p.a.</th></tr>
          </thead>
          <tbody>
            {m.components.filter((c) => c.rate > 0).map((c, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="py-2">
                  {KIND_LABEL[c.kind]}
                  {c.kind === "intro" && (
                    <span className="text-slate-500"> · {c.introMonths} months, {c.introMode === "replaces_base" ? "instead of base" : "on top"}{c.introNeedsBonus ? ", only when bonus conditions met" : ""}</span>
                  )}
                </td>
                <td className="py-2 text-slate-600">{band(c.min, c.max)}</td>
                <td className="py-2 text-right font-medium num">{c.kind === "base" ? "" : "+"}{pct(c.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid md:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-lg">How to earn the bonus</h2>
          {hasBonus && conds.length ? (
            <ul className="mt-3 space-y-2 text-sm">{conds.map((c) => <li key={c} className="flex gap-2"><span className="text-brand-700">✓</span>{c}</li>)}</ul>
          ) : hasBonus ? (
            <p className="mt-3 text-sm text-slate-600">The bank hasn&apos;t published clear conditions. Check the terms.</p>
          ) : (
            <p className="mt-3 text-sm text-slate-600">No bonus conditions. You earn the rate regardless of deposits.</p>
          )}
        </section>
        <section className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-lg">Who can open it</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            <li>{who}</li>
            {e.restricted && <li className="text-amber-800">{e.restricted}</li>}
            {e.introNewCustomersOnly && <li>Welcome rate for new customers only</li>}
          </ul>
        </section>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="font-semibold text-lg mb-3">Rate history</h2>
        <RateHistory points={history} />
        {changes.length > 0 && (
          <ul className="mt-4 text-sm space-y-1">
            {changes.map((c) => (
              <li key={c.id} className="text-slate-600 num">
                {date(c.detectedAt)}: ongoing rate {pct(c.oldOngoing)} → <b>{pct(c.newOngoing)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(m.warnings.length > 0 || m.excluded.length > 0) && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm">
          <h2 className="font-semibold text-amber-900">Notes on the bank&apos;s data</h2>
          <ul className="mt-2 space-y-1 text-amber-900 list-disc pl-5">
            {m.warnings.map((w) => <li key={w}>{w}</li>)}
            {m.excluded.map((x, i) => <li key={i}>{pct(x.rate)} not counted: {x.reason}</li>)}
          </ul>
        </section>
      )}

      <footer className="text-xs text-slate-500 space-y-2">
        <p>
          Source: {p.bank}&apos;s Consumer Data Right product data, last updated by the bank {date(p.lastUpdated)}.{" "}
          Conditions interpreted {m.source === "gemini" ? "with AI assistance and checked against rules" : "automatically"}; rates are exactly as published.
          Confirm details with the bank before applying.
        </p>
        <ReportForm productId={p.id} />
      </footer>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "DepositAccount",
            name: p.name,
            provider: { "@type": "BankOrCreditUnion", name: p.bank },
            interestRate: +(h.maxRate * 100).toFixed(2),
            url: `${SITE.url}/accounts/${p.bankSlug}/${p.slug}`,
          }),
        }}
      />
    </div>
  );
}
