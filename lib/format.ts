export const pct = (r: number | null | undefined, dp = 2) =>
  r === null || r === undefined || !Number.isFinite(r) ? "–" : `${(r * 100).toFixed(dp)}%`;

export const money = (n: number, cents = false) =>
  (n < 0 ? "-$" : "$") +
  Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });

export const band = (min: number, maxIn: number | null) => {
  const max = maxIn !== null && maxIn >= 1e9 ? null : maxIn;
  return max === null
    ? min <= 0 ? "Any balance" : `Over ${money(min)}`
    : min <= 0.01 ? `Up to ${money(max)}` : `${money(min)} – ${money(max)}`;
};

export const date = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "–";
