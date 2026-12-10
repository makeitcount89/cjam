import "server-only";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Wraps a cron job: checks CRON_SECRET (header, or ?secret= for manual runs) and that Supabase is set up. */
export async function cronHandler(req: Request, job: (db: SupabaseClient) => Promise<unknown>, revalidate = true) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (!secret || given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  try {
    const result = await job(db);
    if (revalidate) revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, result });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message ?? e) }, { status: 500 });
  }
}
