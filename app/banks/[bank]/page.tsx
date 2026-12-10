import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BankLogo from "@/components/BankLogo";
import { headlineRates } from "@/lib/calc";
import { listProducts } from "@/lib/db";
import { pct } from "@/lib/format";

export const revalidate = 3600;
export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
type Params = { params: Promise<{ bank: string }> };

async function load(slug: string) {
  return (await listProducts()).filter((p) => p.bankSlug === slug);
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { bank } = await params;
  const list = await load(bank);
  if (!list.length) return { title: "Bank not found" };
  const best = Math.max(...list.map((p) => headlineRates(p.model).maxRate));
  return {
    title: `${list[0].bank} savings account rates (up to ${pct(best)})`,
    description: `All ${list[0].bank} savings accounts compared: rates, bonus conditions and welcome offers from official open banking data, updated daily.`,
    alternates: { canonical: `/banks/${bank}` },
  };
}

export default async function BankPage({ params }: Params) {
  const { bank } = await params;
  const list = await load(bank);
  if (!list.length) notFound();
  const rows = list.map((p) => ({ p, h: headlineRates(p.model) })).sort((a, b) => b.h.maxRate - a.h.maxRate);
  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center gap-4">
        <BankLogo src={list[0].logo} name={list[0].bank} size={56} />
        <h1 className="text-3xl font-bold">{list[0].bank} savings accounts</h1>
      </div>
      <div className="mt-6 bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">Account</th>
              <th className="px-4 py-3 font-medium text-right">Max</th>
              <th className="px-4 py-3 font-medium text-right">Ongoing</th>
              <th className="px-4 py-3 font-medium text-right">Base</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, h }) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-4 py-3">
                  <Link href={`/accounts/${p.bankSlug}/${p.slug}`} className="font-medium hover:underline">{p.name}</Link>
                  {(p.model.eligibility.business || p.model.eligibility.restricted) && (
                    <span className="ml-2 text-xs text-amber-700">{p.model.eligibility.restricted ?? "Business"}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right num font-semibold text-brand-700">{pct(h.maxRate)}</td>
                <td className="px-4 py-3 text-right num">{pct(h.ongoingRate)}</td>
                <td className="px-4 py-3 text-right num">{pct(h.baseRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500 mt-3">Rates for a $10,000 balance. Max includes welcome rates and bonus conditions.</p>
    </div>
  );
}
