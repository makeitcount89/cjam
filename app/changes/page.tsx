import type { Metadata } from "next";
import Link from "next/link";
import { recentChanges } from "@/lib/db";
import { date, pct } from "@/lib/format";

export const revalidate = 1800;
export const metadata: Metadata = {
  title: "Savings rate changes this week",
  description: "Every savings rate rise and cut by Australian banks, detected daily from official open banking data.",
};

export default async function Changes() {
  const changes = await recentChanges(200);
  const groups = new Map<string, typeof changes>();
  for (const c of changes) {
    const d = c.detectedAt.slice(0, 10);
    groups.set(d, [...(groups.get(d) ?? []), c]);
  }
  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold">Savings rate changes</h1>
      <p className="text-slate-600 mt-2">We check every bank every day. Here&apos;s what changed.</p>
      {changes.length === 0 && (
        <p className="mt-8 bg-white rounded-xl border border-slate-200 p-6 text-slate-600">
          No changes recorded yet. Changes appear here after the second daily data refresh.
        </p>
      )}
      {[...groups].map(([day, list]) => (
        <section key={day} className="mt-8">
          <h2 className="font-semibold text-slate-500 text-sm uppercase tracking-wide">{date(day)}</h2>
          <ul className="mt-3 space-y-2">
            {list.map((c) => {
              const up = (c.newOngoing ?? 0) > (c.oldOngoing ?? 0) + 1e-6;
              const down = (c.newOngoing ?? 0) < (c.oldOngoing ?? 0) - 1e-6;
              return c.product && (
                <li key={c.id} className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="flex justify-between gap-3">
                    <Link href={`/accounts/${c.product.bankSlug}/${c.product.slug}`} className="font-medium hover:underline">
                      {c.product.bank} — {c.product.name}
                    </Link>
                    <span className={`num font-semibold whitespace-nowrap ${up ? "text-brand-700" : down ? "text-rose-600" : "text-slate-600"}`}>
                      {pct(c.oldOngoing)} → {pct(c.newOngoing)}
                    </span>
                  </div>
                  <ul className="mt-1 text-xs text-slate-500 space-y-0.5">
                    {c.details.slice(0, 4).map((d, i) => (
                      <li key={i} className="num">{d.label}: {d.old === null ? "new" : pct(d.old)} → {d.new === null ? "removed" : pct(d.new)}</li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
