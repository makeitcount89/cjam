import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/products.json";
import { buildModel, interpretWithRules, parseConditions } from "../lib/normalise";
import { annualInterestAt, calculate, DEFAULT_PROFILE, headlineRates } from "../lib/calc";
import { mergeInterpretation } from "../lib/gemini";
import type { Profile, RawProduct } from "../lib/types";

const F = fixtures as unknown as Record<string, { brand: string; raw: RawProduct }>;
const model = (k: string) => buildModel(F[k].raw, interpretWithRules(F[k].raw, F[k].brand));
const card = (k: string) => ({ id: k, model: model(k) });
const r2 = (x: number) => Math.round(x * 10000) / 100; // decimal -> % with 2dp

describe("rules interpretation of real bank data", () => {
  it("ING: base + bonus, welcome rate added on top, $100 growth condition", () => {
    const m = model("ing");
    const h = headlineRates(m);
    expect(r2(h.baseRate)).toBe(2.75);
    expect(r2(h.ongoingRate)).toBe(5.9);
    expect(r2(h.maxRate)).toBe(6.5);
    expect(m.conditions.balanceGrowthMin).toBe(100);
    const intro = m.components.find((c) => c.kind === "intro")!;
    expect(intro.introMonths).toBe(4); // text says 4 months even though the ISO field says P1M
    expect(intro.introMode).toBe("additive");
  });

  it("Ubank: bonus needs $1 growth, intro only paid with bonus", () => {
    const m = model("ubank");
    expect(m.conditions.balanceGrowthMin).toBe(1);
    expect(m.components.find((c) => c.kind === "intro")?.introNeedsBonus).toBe(true);
    const withdraws: Profile = { ...DEFAULT_PROFILE, withdraws: true };
    const r = calculate(card("ubank"), withdraws);
    expect(r.bonusMet).toBe(false);
    expect(r.interest).toBe(0); // no base rate: missing the bonus means nothing
  });

  it("Revolut: paid plans and replacing intro rate are handled conservatively", () => {
    const m = model("revolut");
    const h = headlineRates(m);
    expect(r2(h.ongoingRate)).toBe(3); // Standard (free) plan only
    const intro = m.components.find((c) => c.kind === "intro")!;
    expect(intro.introMode).toBe("replaces_base");
    expect(intro.introMonths).toBe(3);
    expect(r2(h.maxRate)).toBe(6.5); // not 6.5 + 3
  });

  it("Bankwest: excludes competition-winner and selected-customer rates", () => {
    const m = model("bankwest");
    expect(m.components.every((c) => c.rate < 0.1)).toBe(true);
    expect(m.excluded.some((x) => r2(x.rate) === 11.5)).toBe(true);
    expect(m.components.some((c) => c.kind === "bonus")).toBe(false);
  });

  it("Defence Bank Salute: bonus stated as total rate, restricted to ADF members", () => {
    const m = model("defence-salute");
    // "Bonus rate is the total rate payable for the first 12 months" -> 6% for 12 months, then 4.25%
    expect(r2(headlineRates(m).maxRate)).toBe(6);
    expect(r2(headlineRates(m).ongoingRate)).toBe(4.25);
    expect(m.eligibility.restricted).toBeTruthy();
  });

  it("ignores implausible published rates (225%)", () => {
    const m = model("tcu-225");
    expect(m.components.every((c) => c.rate <= 0.15)).toBe(true);
    expect(m.warnings.join(" ")).toMatch(/implausible/i);
  });

  it("restricted membership is detected from free text", () => {
    expect(model("teachers").eligibility.restricted).toMatch(/Restricted membership/);
    expect(model("teachers").eligibility.ageMax).toBe(29);
  });
});

describe("condition parsing", () => {
  it("parses deposits, card purchases and withdrawals", () => {
    const c = parseConditions([
      "Deposit at least $1,000 each month and make 5 or more eligible card purchases from your linked account.",
      "No withdrawals during the month.",
    ]);
    expect(c.monthlyDepositMin).toBe(1000);
    expect(c.cardPurchasesMin).toBe(5);
    expect(c.noWithdrawals).toBe(true);
    expect(c.other).toEqual([]);
  });
  it("keeps unparseable conditions for the user to check", () => {
    const c = parseConditions(["Must hold an active home loan with us."]);
    expect(c.other.length).toBe(1);
  });
});

describe("interest maths", () => {
  const comps = [
    { kind: "base" as const, rate: 0.01, min: 0, max: null },
    { kind: "bonus" as const, rate: 0.04, min: 0, max: 50000 },
  ];
  it("applies balance bands to the portion in each band", () => {
    expect(annualInterestAt(comps, 100000, true, false)).toBeCloseTo(100000 * 0.01 + 50000 * 0.04, 0);
    expect(annualInterestAt(comps, 100000, false, false)).toBeCloseTo(1000, 0);
  });
  it("12 months with no deposits is close to simple annual interest", () => {
    const r = calculate({ id: "x", model: { ...model("ing"), components: [{ kind: "base", rate: 0.05, min: 0, max: null }] } }, { ...DEFAULT_PROFILE, balance: 10000, monthlyDeposit: 0 });
    expect(r.interest).toBeGreaterThan(500);
    expect(r.interest).toBeLessThan(515); // monthly compounding
  });
});

describe("gemini merge safeguards", () => {
  it("cannot re-include a selected-customer rate, and keeps rate numbers from the bank", () => {
    const raw = F["bankwest"].raw;
    const rules = interpretWithRules(raw, "Bankwest");
    const fake = {
      decisions: (raw.depositRates ?? []).map((_, index) => ({ index, include: true, kind: "base" })),
      conditions: { noWithdrawals: false, other: [] },
      eligibility: { business: false, introNewCustomersOnly: false, restricted: null },
      summary: "x",
      warnings: [],
    };
    const merged = mergeInterpretation(raw, rules, fake);
    const m = buildModel(raw, merged);
    expect(m.components.every((c) => r2(c.rate) !== 11.5)).toBe(true); // overlap rule keeps the lowest
    const bonusIdx = (raw.depositRates ?? []).findIndex((r) => /selected customers/i.test(r.additionalInfo ?? ""));
    expect(merged.decisions[bonusIdx].include).toBe(false);
  });
  it("rejects out-of-range values", () => {
    const raw = F["ing"].raw;
    const merged = mergeInterpretation(raw, interpretWithRules(raw, "ING"), {
      decisions: [{ index: 99, include: true, kind: "bonus" }],
      conditions: { monthlyDepositMin: -5, cardPurchasesMin: 5000, noWithdrawals: false, other: [] },
      eligibility: { ageMin: 500, business: false, introNewCustomersOnly: false },
    });
    expect(merged.conditions.monthlyDepositMin).toBeNull();
    expect(merged.conditions.cardPurchasesMin).toBeNull();
    expect(merged.eligibility.ageMin).toBe(18); // invalid AI value falls back to the bank's structured MIN_AGE
    expect(merged.decisions.length).toBe((raw.depositRates ?? []).length);
  });
});
