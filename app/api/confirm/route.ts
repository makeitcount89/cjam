import { NextResponse } from "next/server";
import { rank } from "@/lib/calc";
import { getDb, listProducts } from "@/lib/db";
import { alertEmail, emailEnabled, sendEmail } from "@/lib/email";
import { sanitizeProfile } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const db = getDb();
  const back = (status: string) => NextResponse.redirect(`${SITE.url}/subscribed?status=${status}`, 303);
  if (!db || token.length < 20) return back("invalid");
  const { data: sub } = await db.from("subscribers").select("*").eq("token", token).maybeSingle();
  if (!sub) return back("invalid");
  if (!sub.confirmed) {
    const products = await listProducts();
    const profile = sanitizeProfile(sub.profile);
    const ranked = rank(products, profile);
    const byId = new Map(products.map((p) => [p.id, p]));
    await db.from("subscribers").update({
      confirmed: true, confirmed_at: new Date().toISOString(), unsubscribed_at: null,
      last_best: ranked[0] ? { id: ranked[0].id, interest: ranked[0].interest } : null,
      last_alert_at: new Date().toISOString(),
    }).eq("id", sub.id);
    if (emailEnabled() && ranked.length) {
      const { subject, html } = alertEmail({ token, profile, reason: "welcome", current: null, top: ranked.slice(0, 3).map((r) => ({ r, p: byId.get(r.id)! })) });
      await sendEmail(sub.email, subject, html).catch(() => {});
    }
  }
  return back("confirmed");
}
