import type { HistoryPoint } from "@/lib/db";
import { date, pct } from "@/lib/format";

/** Small server-rendered step chart of the ongoing and max rate over time. */
export default function RateHistory({ points }: { points: HistoryPoint[] }) {
  const pts = points.filter((p) => p.ongoing_rate !== null);
  if (pts.length < 2) return <p className="text-sm text-slate-500">We&apos;ll chart this account&apos;s rate history as we collect it each day.</p>;
  const W = 640, H = 200, P = { l: 44, r: 12, t: 12, b: 26 };
  const t0 = new Date(pts[0].day).getTime(), t1 = new Date(pts[pts.length - 1].day).getTime() || t0 + 1;
  const vals = pts.flatMap((p) => [p.ongoing_rate!, p.max_rate ?? p.ongoing_rate!]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 0.005) { lo -= 0.0025; hi += 0.0025; }
  const x = (d: string) => P.l + ((new Date(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const step = (get: (p: HistoryPoint) => number) =>
    pts.map((p, i) => `${i ? `H${x(p.day).toFixed(1)}V` : `M${x(p.day).toFixed(1)},`}${y(get(p)).toFixed(1)}`).join("");
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Rate history chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{pct(t)}</text>
          </g>
        ))}
        <path d={step((p) => p.max_rate ?? p.ongoing_rate!)} fill="none" stroke="#a7f3d0" strokeWidth="2" />
        <path d={step((p) => p.ongoing_rate!)} fill="none" stroke="#047857" strokeWidth="2.5" />
        <text x={P.l} y={H - 6} fontSize="11" fill="#64748b">{date(pts[0].day)}</text>
        <text x={W - P.r} y={H - 6} fontSize="11" fill="#64748b" textAnchor="end">{date(pts[pts.length - 1].day)}</text>
      </svg>
      <figcaption className="text-xs text-slate-500 flex gap-4 mt-1">
        <span><span className="inline-block w-3 h-0.5 bg-brand-700 align-middle mr-1" />Ongoing rate (conditions met)</span>
        <span><span className="inline-block w-3 h-0.5 bg-brand-100 align-middle mr-1" />Including welcome rate</span>
      </figcaption>
    </figure>
  );
}
