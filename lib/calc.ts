// Pure interest maths, shared by the browser calculator and the server (alerts, snapshots).

import type { Component, ProductModel, Profile } from "./types";

type Priceable = { id: string; model: ProductModel };

export const DEFAULT_PROFILE: Profile = {
  balance: 20000,
  monthlyDeposit: 500,
  age: null,
  cardPurchases: 5,
  withdraws: false,
  newCustomer: true,
  business: false,
  months: 12,
};

/** Reference profile used for headline rates in tables, history and SEO pages. */
export const HEADLINE_PROFILE: Profile = {
  ...DEFAULT_PROFILE,
  balance: 10000,
  monthlyDeposit: 1000,
  cardPurchases: 20,
};

const covers = (c: Component, x: number) => x >= c.min && (c.max === null || x <= c.max + 0.99);

/**
 * Annual interest that would accrue on balance B at the rates in force this month.
 * Balance bands are applied to the portion of the balance inside each band.
 */
export function annualInterestAt(
  components: Component[],
  B: number,
  bonusMet: boolean,
  introActive: boolean,
): number {
  if (B <= 0) return 0;
  const points = new Set<number>([0, B]);
  for (const c of components) {
    if (c.min > 0 && c.min < B) points.add(c.min);
    if (c.max !== null && c.max < B) points.add(c.max);
  }
  const edges = [...points].sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i], b = edges[i + 1];
    if (b <= a) continue;
    const mid = (a + b) / 2;
    let base = 0, bonus = 0, introAdd = 0, introRep = 0;
    for (const c of components) {
      if (!covers(c, mid)) continue;
      if (c.kind === "base") base += c.rate;
      else if (c.kind === "bonus") bonus += c.rate;
      else if (introActive && (!c.introNeedsBonus || bonusMet)) {
        if (c.introMode === "replaces_base") introRep = Math.max(introRep, c.rate);
        else introAdd += c.rate;
      }
    }
    const rate = (introRep > 0 ? introRep : base) + (bonusMet ? bonus : 0) + introAdd;
    total += (b - a) * rate;
  }
  return total;
}

export interface CalcResult {
  id: string;
  eligible: boolean;
  reason: string | null;
  interest: number;
  effectiveRate: number;
  firstRate: number;
  ongoingRate: number;
  bonusMet: boolean;
  hasBonus: boolean;
  introMonths: number;
  met: string[];
  unmet: string[];
  checks: string[];
  notes: string[];
}

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-AU");

export function eligibilityFor(model: ProductModel, p: Profile): string | null {
  const e = model.eligibility;
  if (!model.components.length) return "No published interest rate";
  if (e.business !== p.business) return e.business ? "Business account" : "Personal account";
  if (e.restricted) return e.restricted;
  if (p.age !== null) {
    if (e.ageMin !== null && p.age < e.ageMin) return `Minimum age ${e.ageMin}`;
    if (e.ageMax !== null && p.age > e.ageMax) return `Maximum age ${e.ageMax}`;
  } else {
    if (e.ageMax !== null && e.ageMax < 25) return `Ages up to ${e.ageMax} only`;
    if (e.ageMin !== null && e.ageMin >= 50) return `Ages ${e.ageMin}+ only`;
  }
  return null;
}

export function calculate(product: Priceable, p: Profile): CalcResult {
  const m = product.model;
  const c = m.conditions;
  const comps = m.components;
  const hasBonus = comps.some((x) => x.kind === "bonus" && x.rate > 0);
  const reason = eligibilityFor(m, p);

  const met: string[] = [];
  const unmet: string[] = [];
  const notes: string[] = [];
  if (hasBonus) {
    if (c.monthlyDepositMin)
      (p.monthlyDeposit >= c.monthlyDepositMin ? met : unmet).push(`Deposit ${money(c.monthlyDepositMin)}+ each month`);
    if (c.balanceGrowthMin)
      (!p.withdraws && p.monthlyDeposit >= c.balanceGrowthMin ? met : unmet).push(
        c.balanceGrowthMin <= 1 ? "Grow your balance every month" : `Grow your balance by ${money(c.balanceGrowthMin)}+ each month`,
      );
    if (c.cardPurchasesMin)
      (p.cardPurchases >= c.cardPurchasesMin ? met : unmet).push(`${c.cardPurchasesMin}+ card purchases a month`);
    if (c.noWithdrawals) (!p.withdraws ? met : unmet).push("No withdrawals in the month");
  }
  const bonusMet = hasBonus && unmet.length === 0;

  const intro = comps.filter((x) => x.kind === "intro");
  const introEligible = intro.length > 0 && (p.newCustomer || !m.eligibility.introNewCustomersOnly);
  const introMonths = introEligible ? Math.max(...intro.map((x) => x.introMonths ?? 0)) : 0;
  const e = m.eligibility;
  if (p.age === null && (e.ageMin !== null || e.ageMax !== null))
    notes.push(e.ageMin !== null && e.ageMax !== null ? `Ages ${e.ageMin}–${e.ageMax} only` : e.ageMax !== null ? `Ages up to ${e.ageMax} only` : `Ages ${e.ageMin}+ only`);
  if (introEligible && introMonths > 0) notes.push(`Intro rate for the first ${introMonths} month${introMonths > 1 ? "s" : ""}`);
  if (intro.length && !introEligible) notes.push("Intro rate is for new customers only");
  if (intro.some((x) => x.introNeedsBonus) && !bonusMet) notes.push("Intro rate is only paid when bonus conditions are met");

  // Month-by-month simulation; interest credited monthly, deposits at month end.
  let B = p.balance;
  let total = 0;
  let balSum = 0;
  for (let month = 0; month < p.months; month++) {
    balSum += B;
    const i = annualInterestAt(comps, B, bonusMet, introEligible && month < introMonths) / 12;
    total += i;
    B += i + p.monthlyDeposit;
  }
  const avg = balSum / Math.max(1, p.months);
  const ref = p.balance > 0 ? p.balance : Math.max(1, p.monthlyDeposit);
  return {
    id: product.id,
    eligible: reason === null,
    reason,
    interest: total,
    effectiveRate: avg > 0 ? (total / avg) * (12 / p.months) : 0,
    firstRate: annualInterestAt(comps, ref, bonusMet, introEligible && introMonths > 0) / ref,
    ongoingRate: annualInterestAt(comps, ref, bonusMet, false) / ref,
    bonusMet,
    hasBonus,
    introMonths,
    met,
    unmet,
    checks: hasBonus ? c.other : [],
    notes,
  };
}

export function rank(products: Priceable[], p: Profile): CalcResult[] {
  return products
    .map((x) => calculate(x, p))
    .filter((r) => r.eligible && r.interest > 0)
    .sort((a, b) => b.interest - a.interest);
}

/** Headline rates at $10k: max (all conditions + intro), ongoing (conditions, no intro), base only. */
export function headlineRates(model: ProductModel) {
  const B = HEADLINE_PROFILE.balance;
  const c = model.components;
  return {
    maxRate: annualInterestAt(c, B, true, true) / B,
    ongoingRate: annualInterestAt(c, B, true, false) / B,
    baseRate: annualInterestAt(c, B, false, false) / B,
  };
}
