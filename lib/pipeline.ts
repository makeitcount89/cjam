// Shared processing used by the nightly ingest and the seed script.

import type { BrandResult } from "./cdr";
import { headlineRates } from "./calc";
import { buildModel, interpretWithRules, interpretationKey, rateSignature, slugify, stableHash } from "./normalise";
import type { Interpretation, ProductModel, RawProduct } from "./types";

export interface Processed {
  id: string;
  brandId: string;
  productId: string;
  slug: string;
  name: string;
  description: string | null;
  url: string | null;
  raw: RawProduct;
  interpKey: string;
  rateSig: Record<string, number>;
  model: ProductModel;
  headline: ReturnType<typeof headlineRates>;
  lastUpdated: string | null;
}

export const productKey = (brandId: string, productId: string) => `${brandId}:${productId}`;

export function brandSlugs(results: BrandResult[], existing: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set(existing.values());
  for (const r of [...results].sort((a, b) => a.brand.id.localeCompare(b.brand.id))) {
    const prior = existing.get(r.brand.id);
    if (prior) { out.set(r.brand.id, prior); continue; }
    let s = slugify(r.brand.name);
    if (used.has(s)) s = `${s}-${r.brand.id.slice(0, 6)}`;
    used.add(s);
    out.set(r.brand.id, s);
  }
  return out;
}

export function modelFor(raw: RawProduct, brandName: string, cached?: Interpretation | null): ProductModel {
  return buildModel(raw, cached ?? interpretWithRules(raw, brandName));
}

export function processBrand(
  r: BrandResult,
  existingSlugs: Map<string, string>,
  interps: Map<string, Interpretation>,
): Processed[] {
  const used = new Set<string>();
  const out: Processed[] = [];
  const products = [...r.products].sort((a, b) => a.productId.localeCompare(b.productId));
  // Keep existing slugs first so URLs never change.
  for (const raw of products) {
    const s = existingSlugs.get(productKey(r.brand.id, raw.productId));
    if (s) used.add(s);
  }
  for (const raw of products) {
    const id = productKey(r.brand.id, raw.productId);
    let slug = existingSlugs.get(id);
    if (!slug) {
      slug = slugify(raw.name || "account");
      if (used.has(slug)) slug = `${slug}-${stableHash(raw.productId).slice(0, 6)}`;
      used.add(slug);
    }
    const interpKey = interpretationKey(raw);
    const model = modelFor(raw, r.brand.name, interps.get(interpKey));
    out.push({
      id,
      brandId: r.brand.id,
      productId: raw.productId,
      slug,
      name: (raw.name || "Account").trim(),
      description: raw.description?.trim() || null,
      url: raw.applicationUri || raw.additionalInformation?.overviewUri || null,
      raw,
      interpKey,
      rateSig: rateSignature(raw),
      model,
      headline: headlineRates(model),
      lastUpdated: raw.lastUpdated ?? null,
    });
  }
  return out;
}

/** Describe what changed between two rate signatures. Empty if nothing did. */
export function diffSignatures(oldSig: Record<string, number> | null, newSig: Record<string, number>) {
  if (!oldSig) return [];
  const label = (k: string) => {
    const [type, bands, info] = k.split("|");
    const t = type.replace(/_/g, " ").toLowerCase();
    const b = bands === "0-∞" ? "" : ` (${bands.replace("∞", "+").replace(/-/g, "–")})`;
    return `${t[0].toUpperCase()}${t.slice(1)} rate${b}${info ? ` – ${info}` : ""}`;
  };
  const changes: { label: string; old: number | null; new: number | null }[] = [];
  for (const k of new Set([...Object.keys(oldSig), ...Object.keys(newSig)])) {
    const a = oldSig[k] ?? null, b = newSig[k] ?? null;
    if (a === null || b === null ? a !== b : Math.abs(a - b) > 1e-7) changes.push({ label: label(k), old: a, new: b });
  }
  return changes;
}
