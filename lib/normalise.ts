// Turns a raw CDR product into a ProductModel.
//
// Accuracy rules:
//  - Rate numbers and balance bands always come from the bank's data, never from AI.
//  - The interpretation (which rates apply, conditions, intro behaviour) comes from
//    rules below, or from Gemini when available (see gemini.ts). Both produce the
//    same Interpretation shape.
//  - When the data is ambiguous we choose the LOWER outcome and add a warning.

import type {
  Component,
  Conditions,
  Eligibility,
  Interpretation,
  Kind,
  ProductModel,
  RateDecision,
  RawProduct,
  RawRate,
} from "./types";

export const MAX_PLAUSIBLE_RATE = 0.15;

export interface Band {
  min: number;
  max: number | null;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

export function bandsOf(r: RawRate): Band[] {
  const tiers = (r.tiers ?? []).filter(
    (t) => !t.unitOfMeasure || t.unitOfMeasure.toUpperCase() === "DOLLAR",
  );
  if (!tiers.length) return [{ min: 0, max: null }];
  return tiers.map((t) => ({ min: num(t.minimumValue) ?? 0, max: num(t.maximumValue) }));
}

export function rateText(r: RawRate): string {
  return [r.additionalValue, r.additionalInfo, ...(r.tiers ?? []).map((t) => t.additionalInfo)]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const overlaps = (a: Band, b: Band) =>
  a.min < (b.max ?? Infinity) - 1 && b.min < (a.max ?? Infinity) - 1;

// ---------- small text parsers ----------

const RESTRICTED_GROUP =
  /\b(open to|available to|only (for|to)|must be|restricted to|eligible)\b[^.]*\b(employ\w*|ADF|defence|defense|military|veterans?|police|emergency services|teach\w*|education sector|health (sector|professionals?|workers?)|nurs\w*|firefight\w*|union members?|deployed|milestone)\b/i;

const RESTRICTED_RATE =
  /\b(competition|selected customers|from time to time|by invitation|invitation only|invited customers|eligible winners|targeted offer|staff|employees?)\b/i;

function isoMonths(v?: string): number | null {
  if (!v) return null;
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/i.exec(v.trim());
  if (!m) return null;
  const [, y, mo, w, d] = m.map((x) => (x ? parseInt(x, 10) : 0)) as number[];
  const months = y * 12 + mo + Math.round((w * 7 + d) / 30);
  return months > 0 ? months : null;
}

function textMonths(t: string): number | null {
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9, twelve: 12 };
  const m = /\b(\d{1,2}|one|two|three|four|five|six|nine|twelve)[\s-]+months?\b/i.exec(t);
  if (!m) return null;
  const n = words[m[1].toLowerCase()] ?? parseInt(m[1], 10);
  return n > 0 && n <= 36 ? n : null;
}

const dollars = (s: string): number[] =>
  [...s.matchAll(/\$\s?([\d,]+(?:\.\d+)?)(\s?k\b)?/gi)]
    .map((m) => (num(m[1]) ?? 0) * (m[2] ? 1000 : 1))
    .filter((n) => n > 0);

const sentences = (t: string) =>
  t.split(/(?<=[.;!?])\s+|\n+|\s+-\s+|•/).map((s) => s.trim()).filter(Boolean);

export function parseConditions(texts: string[]): Conditions {
  const c: Conditions = {
    monthlyDepositMin: null,
    balanceGrowthMin: null,
    cardPurchasesMin: null,
    noWithdrawals: false,
    other: [],
  };
  for (const text of texts) {
    let matched = false;
    for (const s of sentences(text)) {
      const amounts = dollars(s);
      if (/\bdeposit/i.test(s) && amounts.length && !/\b(balance[s]? (up to|of up to|below|under))\b/i.test(s)) {
        c.monthlyDepositMin = Math.max(c.monthlyDepositMin ?? 0, amounts[0]);
        matched = true;
      }
      if (!/\bdeposit/i.test(s) && amounts.length && /\b(from an external|external (account|source)|salary|pay ?cheque|wages|into (your|the|this|a linked)|paid into|credited to|transfer(red)? (in|into))\b/i.test(s)) {
        c.monthlyDepositMin = Math.max(c.monthlyDepositMin ?? 0, amounts[0]);
        matched = true;
      }
      if (/\b(grow|grows|growing|grown|increase[sd]?|higher than|greater than|more than)\b/i.test(s) && /\bbalance/i.test(s)) {
        const amt = amounts.find((a) => a < 100000) ?? 1;
        c.balanceGrowthMin = Math.max(c.balanceGrowthMin ?? 0, amt);
        matched = true;
      }
      const card = /\b(\d{1,3})\s+(?:or more\s+)?(?:[a-z\/-]+\s+){0,4}(purchases|transactions|payments|card transactions)\b/i.exec(s);
      if (card && /(card|purchase|eftpos|tap|transaction|payment)/i.test(s)) {
        c.cardPurchasesMin = Math.max(c.cardPurchasesMin ?? 0, parseInt(card[1], 10));
        matched = true;
      }
      if (/\b(no withdrawals?|not make (any )?withdrawals?|without (making )?(any |a )?withdrawals?|no more than (one|1|two|2) withdrawals?|zero withdrawals?)\b/i.test(s)) {
        c.noWithdrawals = true;
        matched = true;
      }
      if (/\bwithdraw/i.test(s) && /\b(no|not|without|zero)\b/i.test(s)) {
        c.noWithdrawals = true;
        matched = true;
      }
    }
    if (!matched && text.length > 12 && !c.other.some((o) => o.slice(0, 50) === text.slice(0, 50))) c.other.push(text.slice(0, 240));
  }
  return c;
}

export function parseEligibility(raw: RawProduct, brandName = ""): Eligibility {
  const e: Eligibility = {
    ageMin: null,
    ageMax: null,
    business: false,
    introNewCustomersOnly: false,
    restricted: null,
  };
  for (const el of raw.eligibility ?? []) {
    const t = (el.eligibilityType || "").toUpperCase();
    const v = num(el.additionalValue);
    if (t === "MIN_AGE" && v !== null && v < 120) e.ageMin = v;
    if (t === "MAX_AGE" && v !== null && v < 120) e.ageMax = v;
    if (t === "BUSINESS") e.business = true;
    if (t === "STAFF") e.restricted = "Staff only";
    if (t === "STUDENT") e.restricted = "Students only";
    if (t === "PENSION_RECIPIENT") e.restricted = "Pension recipients only";
    const info = `${el.additionalValue ?? ""} ${el.additionalInfo ?? ""}`;
    if ((t === "OTHER" || t === "EMPLOYMENT_STATUS") && RESTRICTED_GROUP.test(info) && !e.restricted)
      e.restricted = "Restricted membership: " + info.replace(/\s+/g, " ").trim().slice(0, 140);
  }
  const name = raw.name || "";
  if (/\b(business|commercial|corporate|company|incorporated|clubs?|community|organisation|association|not[- ]for[- ]profit|farm|agri|trust account|statutory)\b/i.test(name) ||
      /\b(business|commbiz)\b/i.test(brandName)) e.business = true;
  const under = /\bunder\s+(\d{2})\b/i.exec(name);
  if (under && e.ageMax === null) e.ageMax = parseInt(under[1], 10) - 1;
  const plus = /\b(\d{2})\s*\+|\bover\s+(\d{2})\b/i.exec(name);
  if (plus && e.ageMin === null) e.ageMin = parseInt(plus[1] ?? plus[2], 10);
  if (/\b(kids?|child(ren)?|junior|youth|teen|minor|young savers?)\b/i.test(name) && e.ageMax === null) e.ageMax = 17;
  if (/\bstudent\b/i.test(name) && !e.restricted) e.restricted = "Students only";
  if (/\b(staff|employee)\b/i.test(name)) e.restricted = "Staff only";
  if (/\bterm deposit\b/i.test(name)) e.restricted = "Term deposit, not a savings account";
  return e;
}

// ---------- rules-based interpretation ----------

export function interpretWithRules(raw: RawProduct, brandName = ""): Interpretation {
  const rates = raw.depositRates ?? [];
  const warnings: string[] = [];
  const hasVariable = rates.some((r) => /^(VARIABLE|FLOATING|MARKET_LINKED)$/i.test(r.depositRateType));
  const eligibility = parseEligibility(raw, brandName);

  const decisions: RateDecision[] = rates.map((r, index) => {
    const type = (r.depositRateType || "").toUpperCase();
    const text = rateText(r);
    let kind: Kind = "base";
    let include = true;
    let excludeReason: string | null = null;
    if (/^(VARIABLE|FLOATING|MARKET_LINKED)$/.test(type)) kind = "base";
    else if (/^(BONUS|BUNDLE_BONUS)$/.test(type)) kind = "bonus";
    else if (type === "INTRODUCTORY") kind = "intro";
    else if (type === "FIXED") {
      kind = "base";
      if (hasVariable) {
        include = false;
        excludeReason = "Fixed or promotional rate offered alongside the standard rate";
      }
    } else {
      include = false;
      excludeReason = `Unsupported rate type ${type}`;
    }
    if (include && RESTRICTED_RATE.test(text)) {
      include = false;
      excludeReason = "Only offered to selected customers";
    }
    // A "bonus" that only lasts a few months after opening is really a welcome rate.
    if (include && kind === "bonus" && /\b(new accounts?|after (account )?opening|from (the date of )?(account )?opening|welcome|introductory|first (\d{1,2}|one|two|three|four|five|six|nine|twelve) months)\b/i.test(text) && textMonths(text))
      kind = "intro";
    const d: RateDecision = { index, include, kind, excludeReason };
    if (kind === "bonus" && /\b(total (interest )?rate|includes? the (base|standard|variable) rate|inclusive of (the )?(base|standard))\b/i.test(text))
      d.isTotal = true;
    if (kind === "intro") {
      const months = textMonths(r.additionalInfo ?? "") ?? isoMonths(r.additionalValue) ?? textMonths(text);
      if (!months) warnings.push("Introductory period not stated; assumed 4 months");
      d.introMonths = months ?? 4;
      const rate = num(r.rate) ?? 0;
      if (/\b(total (interest )?rate|includes? the (base|standard|variable) rate|inclusive of (the )?(base|standard))\b/i.test(text)) d.introMode = "replaces_base";
      else if (/\b(in addition|on top of|additional to|plus (the |your )?(base|standard|variable))\b/i.test(text)) d.introMode = "additive";
      else if (/\b(revert|instead of|in place of|replac)/i.test(text)) d.introMode = "replaces_base";
      else d.introMode = rate >= 0.03 ? "replaces_base" : "additive";
      d.introNeedsBonus = /\b(only (be )?(paid|applies|applied|payable)|paid only|payable only)\b[^.]*\b(bonus|criteria|conditions)\b/i.test(text);
      if (/\b(new (customer|member|client)s?|new to|haven'?t previously|have not previously|not previously held|first time|welcome)\b/i.test(text))
        eligibility.introNewCustomersOnly = true;
    }
    return d;
  });

  const bonusTexts = decisions
    .filter((d) => d.include && d.kind === "bonus")
    .map((d) => rateText(rates[d.index]))
    .filter(Boolean);
  const conditions = parseConditions([...new Set(bonusTexts)]);
  if (bonusTexts.length === 0 && decisions.some((d) => d.include && d.kind === "bonus"))
    warnings.push("Bonus rate published without conditions; check with the bank");

  return { source: "rules", decisions, conditions, eligibility, summary: null, warnings };
}

// ---------- build the model ----------

export function buildModel(raw: RawProduct, interp: Interpretation): ProductModel {
  const rates = raw.depositRates ?? [];
  const warnings = [...interp.warnings];
  const excluded: { rate: number; reason: string }[] = [];
  type Cand = { d: RateDecision; rate: number; bands: Band[] };
  const cands: Cand[] = [];

  for (const d of interp.decisions) {
    const r = rates[d.index];
    if (!r) continue;
    const rate = num(r.rate);
    if (rate === null) continue;
    if (rate < 0 || rate > MAX_PLAUSIBLE_RATE) {
      excluded.push({ rate, reason: `Implausible rate published (${(rate * 100).toFixed(2)}%), likely a data error by the bank` });
      if (!warnings.includes("Bank published an implausible rate; it has been ignored"))
        warnings.push("Bank published an implausible rate; it has been ignored");
      continue;
    }
    if (!d.include) {
      if (rate > 0) excluded.push({ rate, reason: d.excludeReason || "Not generally available" });
      continue;
    }
    cands.push({ d, rate, bands: bandsOf(r) });
  }

  // Resolve overlapping rates of the same kind (e.g. different paid plans):
  // keep the lowest so we never overstate. Gemini may intentionally stack bonuses.
  const components: Component[] = [];
  for (const kind of ["base", "bonus", "intro"] as Kind[]) {
    const list = cands.filter((c) => c.d.kind === kind).sort((a, b) => a.rate - b.rate);
    const accepted: Band[] = [];
    let dropped = false;
    for (const c of list) {
      const stack = kind === "bonus" && interp.source === "gemini";
      const bands = c.bands.filter((b) => stack || !accepted.some((a) => overlaps(a, b)));
      if (bands.length < c.bands.length) {
        const dup = components.some((x) => x.kind === kind && x.rate === c.rate);
        if (!dup) {
          dropped = true;
          excluded.push({ rate: c.rate, reason: "Alternative rate for the same balance (e.g. another plan); lower rate shown" });
        }
      }
      for (const b of bands) {
        accepted.push(b);
        let rate = c.rate;
        if (c.d.isTotal && kind !== "base") {
          const base = components.find((x) => x.kind === "base" && b.min >= x.min && (x.max === null || b.min <= x.max));
          rate = Math.max(0, rate - (base?.rate ?? 0));
        }
        components.push({
          kind,
          rate,
          min: b.min,
          max: b.max,
          ...(kind === "intro"
            ? {
                introMonths: c.d.introMonths ?? 4,
                introMode: c.d.introMode ?? "additive",
                introNeedsBonus: !!c.d.introNeedsBonus,
              }
            : {}),
        });
      }
    }
    if (dropped) warnings.push(`Several ${kind} rates overlap; the lowest is used`);
  }
  components.sort((a, b) => a.kind.localeCompare(b.kind) || a.min - b.min);

  return {
    source: interp.source,
    components,
    conditions: interp.conditions,
    eligibility: interp.eligibility,
    summary: interp.summary,
    warnings: [...new Set(warnings)],
    excluded,
  };
}

// ---------- helpers ----------

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "account";
}

/** Stable fingerprint of the rate-relevant parts of a product (for caching AI output). */
export function interpretationKey(raw: RawProduct): string {
  return stableHash(
    JSON.stringify({
      n: raw.name,
      r: raw.depositRates ?? [],
      e: raw.eligibility ?? [],
    }),
  );
}

/** Human-readable rate fingerprint used to detect rate changes day to day. */
export function rateSignature(raw: RawProduct): Record<string, number> {
  const sig: Record<string, number> = {};
  for (const r of raw.depositRates ?? []) {
    const bands = bandsOf(r).map((b) => `${b.min}-${b.max ?? "∞"}`).join(",");
    const key = `${r.depositRateType}|${bands}|${(r.additionalInfo ?? r.additionalValue ?? "").slice(0, 50)}`;
    const rate = num(r.rate);
    if (rate !== null) sig[key] = rate;
  }
  return sig;
}

export function stableHash(s: string): string {
  // FNV-1a 64-bit (two 32-bit halves) — enough for change detection.
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
