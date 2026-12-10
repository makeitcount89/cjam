// Scheduled jobs: ingest (pull bank data), analyze (Gemini), alerts (emails).

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllSavings } from "./cdr";
import { calculate, rank, headlineRates } from "./calc";
import { fetchAll, listProducts } from "./db";
import { alertEmail, emailEnabled, sendEmail } from "./email";
import { geminiEnabled, interpretBatch } from "./gemini";
import { buildModel } from "./normalise";
import { brandSlugs, diffSignatures, processBrand, type Processed } from "./pipeline";
import { sanitizeProfile } from "./profile";
import type { Interpretation, RawProduct } from "./types";

const today = () => new Date().toISOString().slice(0, 10);
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function logRun(db: SupabaseClient, kind: string, started: Date, ok: boolean, stats: unknown) {
  await db.from("ingest_runs").insert({ kind, started_at: started.toISOString(), finished_at: new Date().toISOString(), ok, stats });
}

async function must<T>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

// ---------------- ingest ----------------

export async function runIngest(db: SupabaseClient) {
  const started = new Date();
  try {
    const results = await fetchAllSavings(12);

    const existingBrands = await fetchAll<any>((a, b) => db.from("brands").select("id, slug").range(a, b));
    const bSlugs = brandSlugs(results, new Map(existingBrands.map((b) => [b.id, b.slug])));

    const existing = await fetchAll<any>((a, b) =>
      db.from("products").select("id, slug, rate_sig, max_rate, ongoing_rate").range(a, b),
    );
    const prior = new Map(existing.map((p) => [p.id, p]));
    const slugMap = new Map<string, string>(existing.map((p) => [p.id, p.slug]));

    const analyses = await fetchAll<any>((a, b) => db.from("analyses").select("interp_key, interp").range(a, b));
    const interps = new Map<string, Interpretation>(analyses.map((x) => [x.interp_key, x.interp]));

    // Brands
    await must(
      db.from("brands").upsert(
        results.map((r) => ({
          id: r.brand.id,
          name: r.brand.name,
          slug: bSlugs.get(r.brand.id)!,
          logo: r.brand.logo,
          base_uri: r.brand.baseUri,
          product_count: r.products.length,
          ...(r.error ? { last_error: r.error } : { last_ok_at: started.toISOString(), last_error: null }),
          updated_at: started.toISOString(),
        })),
        { onConflict: "id" },
      ),
    );

    const processed: Processed[] = results.filter((r) => !r.error).flatMap((r) => processBrand(r, slugMap, interps));

    const now = started.toISOString();
    for (const c of chunk(processed, 50)) {
      await must(
        db.from("products").upsert(
          c.map((p) => ({
            id: p.id,
            brand_id: p.brandId,
            product_id: p.productId,
            slug: p.slug,
            name: p.name,
            description: p.description,
            url: p.url,
            raw: p.raw,
            interp_key: p.interpKey,
            rate_sig: p.rateSig,
            model: p.model,
            max_rate: p.headline.maxRate,
            ongoing_rate: p.headline.ongoingRate,
            base_rate: p.headline.baseRate,
            last_updated: p.lastUpdated,
            last_seen: now,
            active: true,
          })),
          { onConflict: "id" },
        ),
      );
    }

    // Daily snapshots + change log
    const day = today();
    for (const c of chunk(processed, 500)) {
      await must(
        db.from("rate_snapshots").upsert(
          c.map((p) => ({ product_id: p.id, day, max_rate: p.headline.maxRate, ongoing_rate: p.headline.ongoingRate, base_rate: p.headline.baseRate })),
          { onConflict: "product_id,day" },
        ),
      );
    }
    const changes = processed
      .map((p) => {
        const old = prior.get(p.id);
        const details = diffSignatures(old?.rate_sig ?? null, p.rateSig);
        return details.length
          ? {
              product_id: p.id,
              old_max: old?.max_rate ?? null,
              new_max: p.headline.maxRate,
              old_ongoing: old?.ongoing_rate ?? null,
              new_ongoing: p.headline.ongoingRate,
              details: details.slice(0, 12),
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    for (const c of chunk(changes, 200)) await must(db.from("rate_changes").insert(c));

    // Products that disappeared from a bank that answered successfully
    const okBrands = results.filter((r) => !r.error).map((r) => r.brand.id);
    for (const c of chunk(okBrands, 50)) {
      await must(db.from("products").update({ active: false }).in("brand_id", c).lt("last_seen", now));
    }

    const stats = {
      brands: results.length,
      brandErrors: results.filter((r) => r.error).map((r) => `${r.brand.name}: ${r.error}`),
      products: processed.length,
      changes: changes.length,
      ms: Date.now() - started.getTime(),
    };
    await logRun(db, "ingest", started, true, stats);
    return stats;
  } catch (e: any) {
    await logRun(db, "ingest", started, false, { error: String(e?.message ?? e) });
    throw e;
  }
}

// ---------------- analyze (Gemini) ----------------

export async function runAnalyze(db: SupabaseClient, budgetMs = 240_000) {
  const started = new Date();
  if (!geminiEnabled()) return { skipped: "GEMINI_API_KEY not set" };
  const deadline = Date.now() + budgetMs;

  const products = await fetchAll<any>((a, b) =>
    db.from("products").select("id, interp_key, brands(name)").eq("active", true).order("id").range(a, b),
  );
  const done = new Set(
    (await fetchAll<any>((a, b) => db.from("analyses").select("interp_key").range(a, b))).map((x) => x.interp_key),
  );
  const pending = new Map<string, { id: string; brand: string }>();
  for (const p of products) if (!done.has(p.interp_key) && !pending.has(p.interp_key)) pending.set(p.interp_key, { id: p.id, brand: p.brands?.name ?? "" });

  let analysed = 0;
  const errors: string[] = [];
  const BATCH = 8;
  const keys = [...pending.keys()];
  for (let i = 0; i < keys.length && Date.now() < deadline - 30_000; i += BATCH) {
    const batchKeys = keys.slice(i, i + BATCH);
    const rows = await must(db.from("products").select("id, raw").in("id", batchKeys.map((k) => pending.get(k)!.id)));
    const rawById = new Map((rows as any[]).map((r) => [r.id, r.raw as RawProduct]));
    const items = batchKeys
      .map((k) => ({ key: k, brand: pending.get(k)!.brand, raw: rawById.get(pending.get(k)!.id)! }))
      .filter((x) => x.raw);
    let res: Map<string, Interpretation>;
    try {
      res = await interpretBatch(items);
    } catch (e: any) {
      errors.push(String(e?.message ?? e).slice(0, 300));
      if (/HTTP 4\d\d/.test(String(e?.message)) && !/429/.test(String(e?.message))) break; // bad key/model: stop
      continue;
    }
    for (const [key, interp] of res) {
      await must(db.from("analyses").upsert({ interp_key: key, interp, model: process.env.GEMINI_MODEL || "gemini-flash-latest" }));
      analysed++;
      // Re-model every product sharing this fingerprint (white-label banks share products).
      const same = await must(db.from("products").select("id, raw").eq("interp_key", key));
      for (const p of same as any[]) {
        const model = buildModel(p.raw, interp);
        const h = headlineRates(model);
        await must(db.from("products").update({ model, max_rate: h.maxRate, ongoing_rate: h.ongoingRate, base_rate: h.baseRate }).eq("id", p.id));
        await must(
          db.from("rate_snapshots").upsert(
            { product_id: p.id, day: today(), max_rate: h.maxRate, ongoing_rate: h.ongoingRate, base_rate: h.baseRate },
            { onConflict: "product_id,day" },
          ),
        );
      }
    }
    await new Promise((r) => setTimeout(r, 4000)); // stay inside free-tier rate limits
  }
  const stats = { pending: pending.size, analysed, remaining: Math.max(0, pending.size - analysed), errors };
  await logRun(db, "analyze", started, errors.length === 0, stats);
  return stats;
}

// ---------------- alerts ----------------

const THROTTLE_MS = 3 * 24 * 3600 * 1000;

export async function runAlerts(db: SupabaseClient) {
  const started = new Date();
  if (!emailEnabled()) return { skipped: "RESEND_API_KEY not set" };
  const products = await listProducts();
  const byId = new Map(products.map((p) => [p.id, p]));
  const since = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  const changed = new Set(
    ((await must(db.from("rate_changes").select("product_id").gte("detected_at", since))) as any[]).map((r) => r.product_id),
  );
  const subs = await fetchAll<any>((a, b) =>
    db.from("subscribers").select("*").eq("confirmed", true).is("unsubscribed_at", null).range(a, b),
  );

  let sent = 0;
  for (const s of subs) {
    const profile = sanitizeProfile(s.profile);
    const ranked = rank(products, profile);
    const best = ranked[0];
    if (!best) continue;
    const current = s.current_product_id && byId.get(s.current_product_id) ? calculate(byId.get(s.current_product_id)!, profile) : null;
    const last = s.last_best as { id: string; interest: number } | null;
    const currentChanged = !!current && changed.has(current.id);
    const betterBest = !last || (best.id !== last.id && best.interest > last.interest + Math.max(10, last.interest * 0.03));
    const throttled = s.last_alert_at && Date.now() - new Date(s.last_alert_at).getTime() < THROTTLE_MS;
    if (!(currentChanged || (betterBest && !throttled))) continue;

    const { subject, html } = alertEmail({
      token: s.token,
      profile,
      top: ranked.slice(0, 3).map((r) => ({ r, p: byId.get(r.id)! })),
      current: current ? { r: current, p: byId.get(current.id)! } : null,
      reason: currentChanged ? "current-changed" : "better",
    });
    try {
      await sendEmail(s.email, subject, html);
      sent++;
      await db.from("subscribers").update({ last_best: { id: best.id, interest: best.interest }, last_alert_at: new Date().toISOString() }).eq("id", s.id);
    } catch {
      /* keep going */
    }
  }
  const stats = { subscribers: subs.length, sent };
  await logRun(db, "alerts", started, true, stats);
  return stats;
}
