import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { confirmEmail, emailEnabled, sendEmail } from "@/lib/email";
import { sanitizeProfile } from "@/lib/profile";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || body.website) return NextResponse.json({ message: "Thanks!" }); // honeypot
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Alerts aren't switched on yet. Please check back soon." }, { status: 503 });

  const profile = sanitizeProfile(body.profile);
  const current = typeof body.currentProductId === "string" && body.currentProductId.length < 300 ? body.currentProductId : null;

  const { data: existing } = await db.from("subscribers").select("id, token, confirmed").eq("email", email).maybeSingle();
  const token = existing?.token ?? `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  const row = { email, profile, current_product_id: current, token, unsubscribed_at: null };
  const { error } = existing
    ? await db.from("subscribers").update(row).eq("id", existing.id)
    : await db.from("subscribers").insert(row);
  if (error) return NextResponse.json({ error: "Couldn't save your alert. Please try again." }, { status: 500 });

  if (existing?.confirmed) return NextResponse.json({ message: "Updated your alert settings." });
  if (!emailEnabled()) return NextResponse.json({ message: "Saved! We'll be in touch when alerts launch." });
  try {
    const { subject, html } = confirmEmail(token);
    await sendEmail(email, subject, html);
  } catch {
    return NextResponse.json({ error: "Couldn't send the confirmation email. Please try again." }, { status: 502 });
  }
  return NextResponse.json({ message: "Check your inbox and click the link to confirm." });
}
