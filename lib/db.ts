// Data access. Uses Supabase when configured, otherwise the bundled snapshot in
// data/seed.json so the site works (read-only) before the database is set up.

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ProductCard } from "./types";

let client: SupabaseClient | null | undefined;

export function getDb(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}

export function requireDb(): SupabaseClient {
  const db = getDb();
  if (!db) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  return db;
}

interface Seed {
  generatedAt: string;
  products: ProductCard[];
}
let seedCache: Seed | null = null;
async function seed(): Promise<Seed> {
  if (!seedCache) seedCache = (await import("../data/seed.json")).default as unknown as Seed;
  return seedCache;
}

/** Fetch every row of a query, 1000 at a time (Supabase caps responses at 1000 rows). */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const CARD_COLUMNS =
  "id, brand_id, slug, name, description, url, model, last_updated, brands!inner(name, slug, logo), overrides(hidden)";

function toCard(r: any): ProductCard {
  return {
    id: r.id,
    bankId: r.brand_id,
    bank: r.brands?.name ?? "",
    bankSlug: r.brands?.slug ?? "",
    logo: r.brands?.logo ?? null,
    name: r.name,
    slug: r.slug,
    description: r.description ?? null,
    url: r.url ?? null,
    lastUpdated: r.last_updated ?? null,
    model: r.model,
  };
}

export interface DataStatus {
  source: "database" | "snapshot";
  updatedAt: string | null;
}

export async function listProducts(): Promise<ProductCard[]> {
  const db = getDb();
  if (!db) return (await seed()).products;
  const rows = await fetchAll<any>((a, b) =>
    db.from("products").select(CARD_COLUMNS).eq("active", true).order("id").range(a, b),
  );
  const hidden = (r: any) => (Array.isArray(r.overrides) ? r.overrides[0]?.hidden : r.overrides?.hidden);
  return rows.filter((r) => !hidden(r)).map(toCard);
}

export async function dataStatus(): Promise<DataStatus> {
  const db = getDb();
  if (!db) return { source: "snapshot", updatedAt: (await seed()).generatedAt };
  const { data } = await db
    .from("ingest_runs")
    .select("finished_at")
    .eq("kind", "ingest")
    .eq("ok", true)
    .order("finished_at", { ascending: false })
    .limit(1);
  return { source: "database", updatedAt: data?.[0]?.finished_at ?? null };
}

export async function getProduct(bankSlug: string, slug: string): Promise<ProductCard | null> {
  const db = getDb();
  if (!db) return (await seed()).products.find((p) => p.bankSlug === bankSlug && p.slug === slug) ?? null;
  const { data } = await db
    .from("products")
    .select(CARD_COLUMNS)
    .eq("slug", slug)
    .eq("brands.slug", bankSlug)
    .eq("active", true)
    .limit(1);
  return data?.[0] ? toCard(data[0]) : null;
}

export async function getProductById(id: string): Promise<(ProductCard & { affiliateUrl: string | null }) | null> {
  const db = getDb();
  if (!db) {
    const p = (await seed()).products.find((x) => x.id === id);
    return p ? { ...p, affiliateUrl: null } : null;
  }
  const { data } = await db
    .from("products")
    .select("id, brand_id, slug, name, description, url, model, last_updated, brands!inner(name, slug, logo), overrides(hidden, affiliate_url)")
    .eq("id", id)
    .limit(1);
  const r = data?.[0] as any;
  if (!r) return null;
  const o = Array.isArray(r.overrides) ? r.overrides[0] : r.overrides;
  return { ...toCard(r), affiliateUrl: o?.affiliate_url ?? null };
}

export interface HistoryPoint {
  day: string;
  max_rate: number | null;
  ongoing_rate: number | null;
  base_rate: number | null;
}

export async function getHistory(productId: string): Promise<HistoryPoint[]> {
  const db = getDb();
  if (!db) return [];
  const { data } = await db
    .from("rate_snapshots")
    .select("day, max_rate, ongoing_rate, base_rate")
    .eq("product_id", productId)
    .order("day", { ascending: true })
    .limit(400);
  return (data ?? []).map((d: any) => ({
    day: d.day,
    max_rate: d.max_rate === null ? null : Number(d.max_rate),
    ongoing_rate: d.ongoing_rate === null ? null : Number(d.ongoing_rate),
    base_rate: d.base_rate === null ? null : Number(d.base_rate),
  }));
}

export interface ChangeRow {
  id: number;
  productId: string;
  detectedAt: string;
  oldMax: number | null;
  newMax: number | null;
  oldOngoing: number | null;
  newOngoing: number | null;
  details: { label: string; old: number | null; new: number | null }[];
  product: { name: string; slug: string; bank: string; bankSlug: string } | null;
}

export async function recentChanges(limit = 50, productId?: string): Promise<ChangeRow[]> {
  const db = getDb();
  if (!db) return [];
  let q = db
    .from("rate_changes")
    .select("id, product_id, detected_at, old_max, new_max, old_ongoing, new_ongoing, details, products(name, slug, brands(name, slug))")
    .order("detected_at", { ascending: false })
    .limit(limit);
  if (productId) q = q.eq("product_id", productId);
  const { data } = await q;
  const n = (v: any) => (v === null || v === undefined ? null : Number(v));
  return (data ?? []).map((r: any) => ({
    id: r.id,
    productId: r.product_id,
    detectedAt: r.detected_at,
    oldMax: n(r.old_max),
    newMax: n(r.new_max),
    oldOngoing: n(r.old_ongoing),
    newOngoing: n(r.new_ongoing),
    details: Array.isArray(r.details) ? r.details : [],
    product: r.products
      ? { name: r.products.name, slug: r.products.slug, bank: r.products.brands?.name ?? "", bankSlug: r.products.brands?.slug ?? "" }
      : null,
  }));
}
