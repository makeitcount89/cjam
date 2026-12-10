// Builds data/seed.json from live bank data (rules interpretation only).
// The site uses it when Supabase isn't configured. Run: npm run seed
import { writeFileSync } from "node:fs";
import { fetchAllSavings } from "../lib/cdr";
import { brandSlugs, processBrand } from "../lib/pipeline";
import type { ProductCard } from "../lib/types";

const results = await fetchAllSavings(12);
const slugs = brandSlugs(results, new Map());
const products: ProductCard[] = [];
for (const r of results) {
  if (r.error) { console.warn(`skip ${r.brand.name}: ${r.error}`); continue; }
  for (const p of processBrand(r, new Map(), new Map())) {
    if (!p.model.components.length) continue;
    products.push({
      id: p.id, bankId: p.brandId, bank: r.brand.name, bankSlug: slugs.get(r.brand.id)!, logo: r.brand.logo,
      name: p.name, slug: p.slug, description: p.description?.slice(0, 400) ?? null, url: p.url,
      lastUpdated: p.lastUpdated, model: p.model,
    });
  }
}
products.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync("data/seed.json", JSON.stringify({ generatedAt: new Date().toISOString(), products }));
console.log(`${results.filter((r) => !r.error).length}/${results.length} banks, ${products.length} products with rates`);
