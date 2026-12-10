import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

async function unsubscribe(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const db = getDb();
  if (db && token.length >= 20) await db.from("subscribers").update({ unsubscribed_at: new Date().toISOString() }).eq("token", token);
  return token;
}

export async function GET(req: Request) {
  await unsubscribe(req);
  return NextResponse.redirect(`${SITE.url}/subscribed?status=unsubscribed`, 303);
}

// One-click unsubscribe from email clients (RFC 8058)
export async function POST(req: Request) {
  await unsubscribe(req);
  return NextResponse.json({ ok: true });
}
