import { cronHandler } from "@/lib/cron";
import { runAnalyze } from "@/lib/jobs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const GET = (req: Request) => cronHandler(req, (db) => runAnalyze(db, 270_000));
