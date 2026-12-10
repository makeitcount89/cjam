import { NextResponse } from "next/server";
import { getDb, getProductById } from "@/lib/db";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

const safe = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProductById(decodeURIComponent(id));
  if (!p) return NextResponse.redirect(`${SITE.url}/`, 302);
  const db = getDb();
  if (db) await db.from("clicks").insert({ product_id: p.id, referrer: req.headers.get("referer")?.slice(0, 300) ?? null }).then(() => {}, () => {});
  const target = safe(p.affiliateUrl) ?? safe(p.url) ?? `${SITE.url}/accounts/${p.bankSlug}/${p.slug}`;
  return NextResponse.redirect(target, 302);
}
