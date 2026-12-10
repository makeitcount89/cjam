import { cronHandler } from "@/lib/cron";
import { runAlerts } from "@/lib/jobs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const GET = (req: Request) => cronHandler(req, runAlerts, false);
