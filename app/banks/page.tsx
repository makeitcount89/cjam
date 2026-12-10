import type { Metadata } from "next";
import Link from "next/link";
import BankLogo from "@/components/BankLogo";
import { headlineRates } from "@/lib/calc";
import { listProducts } from "@/lib/db";
import { pct } from "@/lib/format";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Savings rates by bank", description: "Every Australian bank's savings accounts and their best rates, from official open banking data." };

export default async function Banks() {
  const products = await listProducts();
  const banks = new Map<string, { name: string; slug: string; logo: string | null; count: number; best: number }>();
  for (const p of products) {
    const b = banks.get(p.bankSlug) ?? { name: p.bank, slug: p.bankSlug, logo: p.logo, count: 0, best: 0 };
    b.count++;
    if (!p.model.eligibility.business && !p.model.eligibility.restricted) b.best = Math.max(b.best, headlineRates(p.model).ongoingRate);
    banks.set(p.bankSlug, b);
  }
  const list = [...banks.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold">Savings accounts by bank</h1>
      <p className="text-slate-600 mt-2">{list.length} banks and credit unions. Best ongoing rate shown is for personal accounts with conditions met.</p>
      <ul className="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((b) => (
          <li key={b.slug}>
            <Link href={`/banks/${b.slug}`} className="flex items-center gap-3 bg-white rounded-xl border border-slate-200 p-3 hover:border-brand-500">
              <BankLogo src={b.logo} name={b.name} size={40} />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{b.name}</p>
                <p className="text-xs text-slate-500">{b.count} account{b.count === 1 ? "" : "s"}</p>
              </div>
              <span className="text-brand-700 font-semibold num">{b.best ? pct(b.best) : "–"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
