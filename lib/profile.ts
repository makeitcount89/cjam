import { DEFAULT_PROFILE } from "./calc";
import type { Profile } from "./types";

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

const get = (p: Params, k: string) => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  return Array.isArray(v) ? v[0] : v ?? undefined;
};
const n = (v: string | undefined, lo: number, hi: number, d: number) => {
  const x = v === undefined ? NaN : Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};

export function profileFromParams(p: Params): Profile {
  const age = get(p, "age");
  return {
    balance: n(get(p, "b"), 0, 10_000_000, DEFAULT_PROFILE.balance),
    monthlyDeposit: n(get(p, "d"), 0, 1_000_000, DEFAULT_PROFILE.monthlyDeposit),
    age: age ? n(age, 0, 110, 30) : null,
    cardPurchases: n(get(p, "c"), 0, 100, DEFAULT_PROFILE.cardPurchases),
    withdraws: get(p, "w") === "1",
    newCustomer: get(p, "n") !== "0",
    business: get(p, "biz") === "1",
    months: 12,
  };
}

export function profileToQuery(p: Profile): string {
  const q = new URLSearchParams({ b: String(p.balance), d: String(p.monthlyDeposit), c: String(p.cardPurchases) });
  if (p.age !== null) q.set("age", String(p.age));
  if (p.withdraws) q.set("w", "1");
  if (!p.newCustomer) q.set("n", "0");
  if (p.business) q.set("biz", "1");
  return q.toString();
}

export function sanitizeProfile(x: any): Profile {
  return profileFromParams({
    b: String(x?.balance ?? ""), d: String(x?.monthlyDeposit ?? ""), c: String(x?.cardPurchases ?? ""),
    age: x?.age === null || x?.age === undefined ? undefined : String(x.age),
    w: x?.withdraws ? "1" : "0", n: x?.newCustomer === false ? "0" : "1", biz: x?.business ? "1" : "0",
  });
}
