// Uses Google Gemini to interpret the free-text parts of a bank's product data
// (bonus conditions, whether an intro rate replaces or adds to the base rate,
// who is eligible). Gemini never supplies rate numbers: those always come from
// the bank. Its answer is validated and merged over the rules-based result.

import type { Conditions, Eligibility, Interpretation, Kind, RateDecision, RawProduct } from "./types";
import { interpretWithRules, rateText } from "./normalise";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiEnabled = () => !!process.env.GEMINI_API_KEY;
const model = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

const SYSTEM = `You interpret Australian bank savings account data published under the Consumer Data Right.
For each product you get its rates (each with an index), tiers (balance bands), and free-text notes.
Return how each rate should be treated for an ordinary new retail customer.

Rules:
- kind: "base" = standard rate everyone gets; "bonus" = extra rate paid only when monthly conditions are met; "intro" = time-limited welcome/introductory rate.
- include=false for rates only for selected/invited customers, competition winners, staff, a paid subscription plan other than the default free plan, or rates that are clearly not offered to new customers. Give excludeReason.
- If several base rates apply to the same balance for different plans, include only the default/free plan.
- If several bonus rates overlap, include them all only if they ADD TOGETHER; if they are alternatives include only the one a typical customer would get.
- isTotal=true when a bonus or intro rate is stated as the TOTAL rate (already including the base rate).
- introMode: "replaces_base" if the intro rate is paid instead of the base rate, "additive" if paid in addition. introMonths = length of the intro period in months. introNeedsBonus=true if the intro rate is only paid when bonus conditions are met.
- conditions describe what is needed EACH MONTH to earn the bonus: monthlyDepositMin ($), balanceGrowthMin ($, use 1 if "grow your balance" with no amount), cardPurchasesMin (count), noWithdrawals. Put anything else needed in "other" as short plain-English strings. Use null when not required.
- eligibility: ageMin/ageMax (years, null if none), business (true if for businesses/organisations), introNewCustomersOnly, restricted = short text if only a specific group can open it (e.g. "ADF members", "Teachers and their families", "Students only"), else null. Ordinary credit union membership open to anyone is NOT restricted.
- summary: one or two plain-English sentences (max 280 chars) describing how to earn the best rate. Factual, no recommendations, no marketing.
- warnings: anything inconsistent or unclear in the data (e.g. text contradicts tiers).
Only use information in the data. Never invent rates.`;

const nullable = (type: string, extra: object = {}) => ({ type, nullable: true, ...extra });

const SCHEMA = {
  type: "OBJECT",
  properties: {
    products: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING" },
          decisions: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                index: { type: "INTEGER" },
                include: { type: "BOOLEAN" },
                kind: { type: "STRING", enum: ["base", "bonus", "intro"] },
                excludeReason: nullable("STRING"),
                isTotal: { type: "BOOLEAN" },
                introMonths: nullable("INTEGER"),
                introMode: nullable("STRING", { enum: ["additive", "replaces_base"] }),
                introNeedsBonus: { type: "BOOLEAN" },
              },
              required: ["index", "include", "kind"],
            },
          },
          conditions: {
            type: "OBJECT",
            properties: {
              monthlyDepositMin: nullable("NUMBER"),
              balanceGrowthMin: nullable("NUMBER"),
              cardPurchasesMin: nullable("INTEGER"),
              noWithdrawals: { type: "BOOLEAN" },
              other: { type: "ARRAY", items: { type: "STRING" } },
            },
            required: ["noWithdrawals", "other"],
          },
          eligibility: {
            type: "OBJECT",
            properties: {
              ageMin: nullable("INTEGER"),
              ageMax: nullable("INTEGER"),
              business: { type: "BOOLEAN" },
              introNewCustomersOnly: { type: "BOOLEAN" },
              restricted: nullable("STRING"),
            },
            required: ["business", "introNewCustomersOnly"],
          },
          summary: { type: "STRING" },
          warnings: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["key", "decisions", "conditions", "eligibility", "summary", "warnings"],
      },
    },
  },
  required: ["products"],
};

function compact(raw: RawProduct, key: string, brand: string) {
  return {
    key,
    brand,
    name: raw.name,
    description: raw.description?.slice(0, 600),
    rates: (raw.depositRates ?? []).map((r, index) => ({
      index,
      type: r.depositRateType,
      ratePercent: +(parseFloat(r.rate) * 100).toFixed(4),
      tiers: (r.tiers ?? []).map((t) => ({ unit: t.unitOfMeasure, min: t.minimumValue, max: t.maximumValue ?? null, info: t.additionalInfo?.slice(0, 200) })),
      text: rateText(r).slice(0, 700),
    })),
    eligibility: (raw.eligibility ?? []).map((e) => ({ type: e.eligibilityType, value: e.additionalValue, info: e.additionalInfo?.slice(0, 300) })),
    features: (raw.features ?? []).slice(0, 15).map((f) => `${f.featureType}${f.additionalValue ? `: ${f.additionalValue}` : ""}${f.additionalInfo ? ` (${f.additionalInfo.slice(0, 150)})` : ""}`),
    constraints: (raw.constraints ?? []).map((c) => `${c.constraintType}: ${c.additionalValue ?? ""} ${c.additionalInfo?.slice(0, 150) ?? ""}`),
  };
}

async function callGemini(payload: unknown): Promise<any> {
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA },
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${ENDPOINT}/${model()}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1) ** 2));
      continue;
    }
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
    return JSON.parse(text);
  }
  throw new Error("Gemini rate limited");
}

const clampNum = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

/** Validate Gemini's answer and merge it over the rules result. Rules veto anything risky. */
export function mergeInterpretation(raw: RawProduct, rules: Interpretation, g: any): Interpretation {
  const n = (raw.depositRates ?? []).length;
  const byIndex = new Map<number, any>();
  for (const d of Array.isArray(g?.decisions) ? g.decisions : []) {
    if (Number.isInteger(d?.index) && d.index >= 0 && d.index < n) byIndex.set(d.index, d);
  }
  const decisions: RateDecision[] = rules.decisions.map((rd) => {
    const d = byIndex.get(rd.index);
    if (!d) return rd;
    const kind: Kind = ["base", "bonus", "intro"].includes(d.kind) ? d.kind : rd.kind;
    // Rules veto: never re-include a rate the rules excluded as selected-customer only or unsupported.
    const vetoed = !rd.include && /selected customers|Unsupported/i.test(rd.excludeReason ?? "");
    const include = vetoed ? false : !!d.include;
    return {
      index: rd.index,
      include,
      kind,
      excludeReason: include ? null : (vetoed ? rd.excludeReason : String(d.excludeReason ?? rd.excludeReason ?? "Not generally available").slice(0, 160)),
      isTotal: !!d.isTotal || !!rd.isTotal,
      ...(kind === "intro"
        ? {
            introMonths: clampNum(d.introMonths, 1, 36) ?? rd.introMonths ?? 4,
            introMode: d.introMode === "replaces_base" || d.introMode === "additive" ? d.introMode : rd.introMode ?? "additive",
            introNeedsBonus: !!d.introNeedsBonus,
          }
        : {}),
    };
  });

  const gc = g?.conditions ?? {};
  const conditions: Conditions = {
    monthlyDepositMin: clampNum(gc.monthlyDepositMin, 1, 100000),
    balanceGrowthMin: clampNum(gc.balanceGrowthMin, 1, 100000),
    cardPurchasesMin: clampNum(gc.cardPurchasesMin, 1, 100),
    noWithdrawals: !!gc.noWithdrawals,
    other: (Array.isArray(gc.other) ? gc.other : []).map((s: unknown) => String(s).slice(0, 200)).slice(0, 6),
  };

  const ge = g?.eligibility ?? {};
  const structuredBusiness = (raw.eligibility ?? []).some((e) => e.eligibilityType === "BUSINESS");
  const eligibility: Eligibility = {
    ageMin: clampNum(ge.ageMin, 0, 110) ?? rules.eligibility.ageMin,
    ageMax: clampNum(ge.ageMax, 0, 110) ?? rules.eligibility.ageMax,
    business: structuredBusiness || !!ge.business,
    introNewCustomersOnly: !!ge.introNewCustomersOnly || rules.eligibility.introNewCustomersOnly,
    restricted: (typeof ge.restricted === "string" && ge.restricted.trim() ? ge.restricted.trim().slice(0, 160) : null) ??
      (/Staff|Term deposit/.test(rules.eligibility.restricted ?? "") ? rules.eligibility.restricted : null),
  };

  return {
    source: "gemini",
    decisions,
    conditions,
    eligibility,
    summary: typeof g?.summary === "string" ? g.summary.slice(0, 400) : null,
    warnings: (Array.isArray(g?.warnings) ? g.warnings : []).map((s: unknown) => String(s).slice(0, 200)).slice(0, 5),
  };
}

export interface AnalyzeInput {
  key: string;
  brand: string;
  raw: RawProduct;
}

/** Interpret a batch of products (one API call). Returns key -> Interpretation; failures are omitted. */
export async function interpretBatch(items: AnalyzeInput[]): Promise<Map<string, Interpretation>> {
  const out = new Map<string, Interpretation>();
  if (!items.length || !geminiEnabled()) return out;
  const result = await callGemini({ products: items.map((i) => compact(i.raw, i.key, i.brand)) });
  for (const g of Array.isArray(result?.products) ? result.products : []) {
    const item = items.find((i) => i.key === g?.key);
    if (!item) continue;
    try {
      out.set(item.key, mergeInterpretation(item.raw, interpretWithRules(item.raw, item.brand), g));
    } catch {
      /* fall back to rules for this product */
    }
  }
  return out;
}
