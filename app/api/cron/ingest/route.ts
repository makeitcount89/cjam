import { cronHandler } from "@/lib/cron";
import { runIngest } from "@/lib/jobs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const GET = (req: Request) => cronHandler(req, runIngest);
