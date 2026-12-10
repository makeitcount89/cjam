import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const message = String(body?.message ?? "").trim().slice(0, 2000);
  if (message.length < 3) return NextResponse.json({ error: "Message required" }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Not available" }, { status: 503 });
  await db.from("reports").insert({
    product_id: typeof body?.productId === "string" ? body.productId.slice(0, 300) : null,
    message,
    email: typeof body?.email === "string" ? body.email.slice(0, 200) || null : null,
  });
  return NextResponse.json({ ok: true });
}
