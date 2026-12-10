import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/db";
import { SITE } from "@/lib/site";

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await listProducts();
  const banks = [...new Set(products.map((p) => p.bankSlug))];
  return [
    { url: `${SITE.url}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE.url}/changes`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE.url}/banks`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE.url}/how-it-works`, changeFrequency: "monthly", priority: 0.3 },
    ...banks.map((b) => ({ url: `${SITE.url}/banks/${b}`, changeFrequency: "daily" as const, priority: 0.6 })),
    ...products.map((p) => ({ url: `${SITE.url}/accounts/${p.bankSlug}/${p.slug}`, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
