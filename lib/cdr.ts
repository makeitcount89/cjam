// Client for the Consumer Data Right (open banking) public product APIs.
// These endpoints are public by law: no API key, no accreditation needed.

import type { RawProduct } from "./types";

const REGISTER =
  "https://api.cdr.gov.au/cdr-register/v1/banking/data-holders/brands/summary";
const UA = "SavingsScout/1.0 (+public CDR product reference data)";

export interface Brand {
  id: string;
  name: string;
  logo: string | null;
  baseUri: string;
}

export interface BrandResult {
  brand: Brand;
  products: RawProduct[];
  error: string | null;
}

async function getJson(url: string, version: string, timeoutMs = 20000): Promise<any> {
  const res = await fetch(url, {
    headers: { "x-v": version, "x-min-v": "1", Accept: "application/json", "User-Agent": UA },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Banks support different API versions; ask for a high one, then fall back. */
async function getVersioned(url: string): Promise<any> {
  let last: unknown;
  for (const v of ["9", "4", "3"]) {
    try {
      return await getJson(url, v);
    } catch (e: any) {
      last = e;
      if (e?.status !== 406 && e?.status !== 400) throw e;
    }
  }
  throw last;
}

/** "ING BANK (Australia) Ltd" -> "ING Bank", "NATIONAL AUSTRALIA BANK" -> "National Australia Bank". */
export function cleanBankName(raw: string): string {
  let n = raw.replace(/\s+/g, " ").trim();
  n = n.replace(/\(Australia\)/gi, "").replace(/\b(Pty\.?|Ltd\.?|Limited|LTD|Inc\.?)(?=\s|$)/gi, "").replace(/\s+/g, " ").trim();
  const COMMON = /^(bank|credit|union|mutual|building|society|national|australia|australian|savings|community|regional|police|teachers|health|people|first|heritage|greater|queensland|victoria|western|southern|northern|coast|country|city)$/i;
  const words = n.split(" ");
  const allCaps = words.length > 1 && n.replace(/\(.*?\)/g, "") === n.replace(/\(.*?\)/g, "").toUpperCase();
  n = words
    .map((w) => {
      if (w.startsWith("(") || w !== w.toUpperCase() || !/[A-Z]/.test(w)) return w;
      if (COMMON.test(w) || (allCaps && w.length > 3)) return w[0] + w.slice(1).toLowerCase();
      return w;
    })
    .join(" ");
  return n || raw.trim();
}

export async function fetchBrands(): Promise<Brand[]> {
  const d = await getJson(REGISTER, "1");
  return (d.data as any[])
    .filter((b) => b.publicBaseUri)
    .map((b) => ({
      id: String(b.dataHolderBrandId ?? b.interimId ?? b.publicBaseUri),
      name: cleanBankName(b.brandName as string),
      logo: b.logoUri ?? null,
      baseUri: String(b.publicBaseUri).replace(/\/+$/, ""),
    }));
}

/** Run async tasks with a concurrency cap. */
export async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function fetchBrandSavings(brand: Brand): Promise<BrandResult> {
  try {
    const list: any[] = [];
    let url: string | null =
      `${brand.baseUri}/cds-au/v1/banking/products?product-category=TRANS_AND_SAVINGS_ACCOUNTS&page-size=100`;
    for (let page = 0; url && page < 20; page++) {
      const d = await getVersioned(url);
      list.push(...(d?.data?.products ?? []));
      const next: string | undefined = d?.links?.next;
      url = next && next !== url ? next : null;
    }
    const details = await pool(list, 4, async (p) => {
      try {
        const d = await getVersioned(
          `${brand.baseUri}/cds-au/v1/banking/products/${encodeURIComponent(p.productId)}`,
        );
        return d.data as RawProduct;
      } catch {
        return null;
      }
    });
    return { brand, products: details.filter((p): p is RawProduct => !!p), error: null };
  } catch (e: any) {
    return { brand, products: [], error: String(e?.message ?? e).slice(0, 200) };
  }
}

export async function fetchAllSavings(concurrency = 12): Promise<BrandResult[]> {
  const brands = await fetchBrands();
  return pool(brands, concurrency, fetchBrandSavings);
}
