"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { DEFAULT_PROFILE, calculate, rank, type CalcResult } from "@/lib/calc";
import { money, pct } from "@/lib/format";
import { profileFromParams, profileToQuery } from "@/lib/profile";
import type { ProductCard, Profile } from "@/lib/types";
import SubscribeForm from "./SubscribeForm";
import BankLogo from "./BankLogo";

export type LiteProduct = Omit<ProductCard, "description">;

const CARD_OPTIONS = [0, 1, 2, 4, 5, 10, 15, 20];

export default function Calculator({ products }: { products: LiteProduct[] }) {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [currentId, setCurrentId] = useState<string>("");
  const [currentText, setCurrentText] = useState("");
  const [shown, setShown] = useState(10);
  const [ready, setReady] = useState(false);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const labelOf = (p: LiteProduct) => `${p.bank} — ${p.name}`;
  const byLabel = useMemo(() => new Map(products.map((p) => [labelOf(p), p.id])), [products]);

  // Read the profile from the URL once (shareable links), then keep the URL in sync.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setProfile(profileFromParams(q));
    const cur = q.get("cur");
    if (cur && byId.has(cur)) {
      setCurrentId(cur);
      setCurrentText(labelOf(byId.get(cur)!));
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ready) return;
    const q = profileToQuery(profile) + (currentId ? `&cur=${encodeURIComponent(currentId)}` : "");
    window.history.replaceState(null, "", `?${q}`);
  }, [profile, currentId, ready]);

  const deferred = useDeferredValue(profile);
  const results = useMemo(() => rank(products, deferred), [products, deferred]);
  const current = useMemo(() => {
    const p = currentId ? byId.get(currentId) : undefined;
    return p ? calculate(p, deferred) : null;
  }, [currentId, byId, deferred]);
  const best = results[0];

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => {
    setProfile((p) => ({ ...p, [k]: v }));
    setShown(10);
  };
  const numIn = (v: string) => Math.max(0, Math.min(10_000_000, Number(v.replace(/[^\d.]/g, "")) || 0));

  return (
    <div className="grid lg:grid-cols-[340px_1fr] gap-6 items-start">
      {/* ---------- Inputs ---------- */}
      <form className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 lg:sticky lg:top-20" onSubmit={(e) => e.preventDefault()}>
        <h2 className="font-semibold text-slate-800">Your situation</h2>
        <Field label="Savings balance">
          <Money value={profile.balance} onChange={(v) => set("balance", numIn(v))} />
        </Field>
        <Field label="Amount you add each month">
          <Money value={profile.monthlyDeposit} onChange={(v) => set("monthlyDeposit", numIn(v))} />
        </Field>
        <Field label="Card purchases per month" hint="Some banks pay bonus interest for using their debit card.">
          <select
            className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
            value={profile.cardPurchases}
            onChange={(e) => set("cardPurchases", Number(e.target.value))}
          >
            {CARD_OPTIONS.map((n) => (
              <option key={n} value={n}>{n === 20 ? "20 or more" : n}</option>
            ))}
          </select>
        </Field>
        <Field label="Your age (optional)" hint="Some accounts are only for certain ages.">
          <input
            type="number" inputMode="numeric" min={0} max={110} placeholder="e.g. 34"
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            value={profile.age ?? ""}
            onChange={(e) => set("age", e.target.value === "" ? null : Math.min(110, Math.max(0, Number(e.target.value))))}
          />
        </Field>
        <div className="space-y-2 pt-1">
          <Toggle checked={profile.withdraws} onChange={(v) => set("withdraws", v)} label="I may withdraw money during the month" />
          <Toggle checked={profile.newCustomer} onChange={(v) => set("newCustomer", v)} label="Include welcome rates for new customers" />
        </div>
        <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1 text-sm">
          {[false, true].map((biz) => (
            <button
              key={String(biz)} type="button"
              onClick={() => set("business", biz)}
              className={`py-1.5 rounded-md ${profile.business === biz ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-600"}`}
            >
              {biz ? "Business" : "Personal"}
            </button>
          ))}
        </div>
        <Field label="Your current account (optional)" hint="See how much more you could earn by switching.">
          <input
            list="all-products"
            placeholder="Start typing your bank…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            value={currentText}
            onChange={(e) => {
              setCurrentText(e.target.value);
              setCurrentId(byLabel.get(e.target.value) ?? "");
            }}
          />
          <datalist id="all-products">
            {products.map((p) => <option key={p.id} value={labelOf(p)} />)}
          </datalist>
        </Field>
      </form>

      {/* ---------- Results ---------- */}
      <section className="space-y-4" aria-live="polite">
        {best && (
          <div className="rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 text-white p-5 shadow-sm">
            <p className="text-brand-100 text-sm">Best for you over the next 12 months</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold num">
              {money(best.interest)} <span className="text-base font-normal text-brand-100">with {byId.get(best.id)?.bank}</span>
            </p>
            {current && (
              <p className="mt-2 text-brand-50">
                {best.interest - current.interest > 1 ? (
                  <>That&apos;s <b className="num">{money(best.interest - current.interest)} more</b> than your {byId.get(current.id)?.name} ({money(current.interest)}).</>
                ) : (
                  <>Your current account is already one of the best for you.</>
                )}
              </p>
            )}
          </div>
        )}

        <p className="text-sm text-slate-500">
          {results.length} accounts you can open, ranked by interest earned on your numbers. Conditions you don&apos;t meet are
          taken into account.
        </p>

        <ol className="space-y-3">
          {results.slice(0, shown).map((r, i) => (
            <li key={r.id}>
              <ResultCard r={r} p={byId.get(r.id)!} rank={i + 1} current={current} />
              {i === 4 && (
                <div className="mt-3 rounded-2xl border border-brand-100 bg-brand-50 p-5">
                  <h3 className="font-semibold text-brand-900">Rates change every week. Let us watch them for you.</h3>
                  <p className="text-sm text-brand-800 mt-1">
                    Get one email when an account beats your best option by a meaningful amount, or when your bank changes its rate.
                    Free. Unsubscribe any time.
                  </p>
                  <SubscribeForm profile={profile} currentProductId={currentId || null} />
                </div>
              )}
            </li>
          ))}
        </ol>
        {shown < results.length && (
          <button
            type="button"
            onClick={() => setShown((s) => s + 15)}
            className="w-full rounded-xl border border-slate-300 bg-white py-3 text-sm font-medium hover:bg-slate-50"
          >
            Show more accounts ({results.length - shown} more)
          </button>
        )}
        {results.length === 0 && (
          <p className="rounded-xl bg-white border p-6 text-slate-600">No accounts match. Try a different balance or remove your age.</p>
        )}
      </section>
    </div>
  );
}

function ResultCard({ r, p, rank, current }: { r: CalcResult; p: LiteProduct; rank: number; current: CalcResult | null }) {
  const diff = current && current.id !== r.id ? r.interest - current.interest : null;
  return (
    <article className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-sm ${rank === 1 ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200"}`}>
      <div className="flex gap-4 items-start">
        <div className="hidden sm:block text-slate-400 font-semibold w-5 pt-2 num">{rank}</div>
        <BankLogo src={p.logo} name={p.bank} />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-slate-500 truncate">{p.bank}</p>
          <h3 className="font-semibold leading-snug">
            <Link href={`/accounts/${p.bankSlug}/${p.slug}`} className="hover:underline">{p.name}</Link>
          </h3>
          <p className="text-sm text-slate-600 mt-1 num">
            {r.introMonths > 0 && Math.abs(r.firstRate - r.ongoingRate) > 1e-5 ? (
              <><b className="text-slate-900">{pct(r.firstRate)}</b> for {r.introMonths} mo, then <b className="text-slate-900">{pct(r.ongoingRate)}</b></>
            ) : (
              <><b className="text-slate-900">{pct(r.ongoingRate)}</b> p.a. on your balance</>
            )}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xl sm:text-2xl font-bold text-brand-700 num">{money(r.interest)}</p>
          <p className="text-xs text-slate-500">in 12 months</p>
          {diff !== null && Math.abs(diff) >= 1 && (
            <p className={`text-xs font-medium num ${diff > 0 ? "text-brand-700" : "text-rose-600"}`}>
              {diff > 0 ? "+" : "−"}{money(Math.abs(diff))} vs yours
            </p>
          )}
        </div>
      </div>
      {(r.met.length > 0 || r.unmet.length > 0 || r.checks.length > 0 || r.notes.length > 0) && (
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {r.met.map((m) => <li key={m} className="rounded-full bg-brand-50 text-brand-800 px-2.5 py-1">✓ {m}</li>)}
          {r.unmet.map((m) => <li key={m} className="rounded-full bg-rose-50 text-rose-700 px-2.5 py-1">✗ {m} (bonus missed)</li>)}
          {r.notes.map((m) => <li key={m} className="rounded-full bg-amber-50 text-amber-800 px-2.5 py-1">{m}</li>)}
          {r.checks.slice(0, 2).map((m) => (
            <li key={m} className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-1" title={m}>
              ⚠ Check: {m.length > 70 ? m.slice(0, 70) + "…" : m}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex gap-2 justify-end">
        <Link href={`/accounts/${p.bankSlug}/${p.slug}`} className="text-sm px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Details</Link>
        <a href={`/go/${encodeURIComponent(p.id)}`} rel="sponsored nofollow noopener" target="_blank" className="text-sm px-3 py-2 rounded-lg bg-brand-700 text-white hover:bg-brand-800">
          Go to {p.bank.length > 22 ? "bank" : p.bank} ↗
        </a>
      </div>
    </article>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-700 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

function Money({ value, onChange }: { value: number; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500">
      <span className="pl-3 text-slate-500">$</span>
      <input
        type="text" inputMode="numeric"
        className="w-full px-2 py-2 rounded-lg outline-none num"
        value={value.toLocaleString("en-AU")}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
      <input type="checkbox" className="w-4 h-4 accent-brand-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
