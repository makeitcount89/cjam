import type { CalcResult } from "./calc";
import { money, pct } from "./format";
import { profileToQuery } from "./profile";
import { SITE } from "./site";
import type { ProductCard, Profile } from "./types";

export const emailEnabled = () => !!process.env.RESEND_API_KEY;

export async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || `${SITE.name} <onboarding@resend.dev>`, to, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(body: string, token?: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f6f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="font-weight:700;font-size:18px;color:#047857;margin-bottom:16px">${esc(SITE.name)}</div>
<div style="background:#fff;border-radius:12px;padding:24px;border:1px solid #e2e8f0">${body}</div>
<p style="font-size:12px;color:#64748b;line-height:1.5;margin-top:16px">General information only, not financial advice. Rates come from the data banks publish under the Consumer Data Right and can change at any time; confirm details with the bank before opening an account.${
    token ? `<br><a href="${SITE.url}/api/unsubscribe?token=${token}" style="color:#64748b">Unsubscribe</a>` : ""
  }</p></div></body></html>`;
}

const row = ({ r, p }: { r: CalcResult; p: ProductCard }, i: number) => `
<tr><td style="padding:10px 0;border-top:1px solid #e2e8f0">
<div style="font-weight:600">${i + 1}. ${esc(p.bank)} — ${esc(p.name)}</div>
<div style="font-size:13px;color:#475569">${pct(r.firstRate)} now${r.introMonths ? `, ${pct(r.ongoingRate)} after ${r.introMonths} months` : ""}${r.met.length ? ` · ${esc(r.met.join(", "))}` : ""}</div>
</td><td style="padding:10px 0;border-top:1px solid #e2e8f0;text-align:right;font-weight:700;color:#047857;white-space:nowrap">${money(r.interest)}</td></tr>`;

export function confirmEmail(token: string) {
  return {
    subject: `Confirm your ${SITE.name} rate alerts`,
    html: layout(`<h1 style="font-size:20px;margin:0 0 12px">One click to confirm</h1>
<p style="line-height:1.6">We'll email you when a savings account beats your current best for your situation, or when your bank changes its rate. No spam, unsubscribe any time.</p>
<p><a href="${SITE.url}/api/confirm?token=${token}" style="display:inline-block;background:#047857;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Confirm my alerts</a></p>`),
  };
}

export function alertEmail(o: {
  token: string;
  profile: Profile;
  top: { r: CalcResult; p: ProductCard }[];
  current: { r: CalcResult; p: ProductCard } | null;
  reason: "welcome" | "better" | "current-changed";
}) {
  const best = o.top[0];
  const gain = o.current ? best.r.interest - o.current.r.interest : 0;
  const subject =
    o.reason === "current-changed" && o.current
      ? `${o.current.p.bank} changed the rate on your ${o.current.p.name}`
      : o.reason === "welcome"
        ? `Your best savings account right now: ${best.p.bank}`
        : `New top savings account for you: ${best.p.bank} (${money(best.r.interest)}/yr)`;
  const intro =
    o.reason === "current-changed" && o.current
      ? `<p style="line-height:1.6"><b>${esc(o.current.p.bank)}</b> just changed its rates. On your numbers your <b>${esc(o.current.p.name)}</b> now earns about <b>${money(o.current.r.interest)}</b> over 12 months.</p>`
      : `<p style="line-height:1.6">Based on a ${money(o.profile.balance)} balance and ${money(o.profile.monthlyDeposit)} deposited each month, here are the accounts that would earn you the most over the next 12 months.</p>`;
  const vs = o.current && gain > 1
    ? `<p style="background:#ecfdf5;border-radius:8px;padding:12px;line-height:1.5">Switching to <b>${esc(best.p.bank)}</b> could earn you about <b>${money(gain)} more</b> than your ${esc(o.current.p.name)} this year.</p>`
    : "";
  const link = `${SITE.url}/?${profileToQuery(o.profile)}`;
  return {
    subject,
    html: layout(
      `${intro}${vs}<table style="width:100%;border-collapse:collapse;font-size:14px">${o.top.map(row).join("")}</table>
<p style="margin-top:20px"><a href="${link}" style="display:inline-block;background:#047857;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">See full comparison</a></p>`,
      o.token,
    ),
  };
}
