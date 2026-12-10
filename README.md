# Savings Scout

Compares every Australian savings account using the official open banking (Consumer Data Right) data that banks are legally required to publish. Instead of ranking by headline rate, it works out **how many dollars you'd actually earn in 12 months** on your balance, deposits and habits. It accounts for bonus conditions, welcome rates that expire, balance bands and eligibility.

## How it works

| Piece | What it does |
|---|---|
| `lib/cdr.ts` | Downloads every bank's savings products from the CDR register (public API, no key needed). |
| `lib/normalise.ts` | Rules that turn messy bank data into a clean rate model. Ignores rates for selected customers, competitions and paid plans, and implausible numbers like 225%. Picks the lower outcome when unsure. |
| `lib/gemini.ts` | Gemini reads the free-text conditions and eligibility rules. Its answer is validated and merged over the rules. **It never supplies rate numbers.** |
| `lib/calc.ts` | Month-by-month interest simulation, shared by the browser calculator and the alert emails. |
| `lib/jobs.ts` | Daily jobs: **ingest** (pull data, record rate changes and history), **analyze** (Gemini), **alerts** (emails). |
| `app/` | Next.js site: calculator, account pages, bank pages, rate-change feed, sitemap. |

Without Supabase configured, the site runs read-only from `data/seed.json` (a snapshot built with `npm run seed`).

## Deploy

### 1. Supabase (free tier is fine)
1. Create a project. Pick the **Sydney** region.
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and click **Run**.
3. **Project Settings → API Keys**: copy the **Project URL** and the **service role / secret key**. The key is server-only; never expose it in client code.

### 2. Vercel
1. Import this GitHub repo. Vercel detects Next.js automatically.
2. **Settings → Environment Variables**:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role / secret key |
| `GEMINI_API_KEY` | Your Gemini API key |
| `CRON_SECRET` | Any long random string (e.g. from a password generator) |
| `NEXT_PUBLIC_SITE_URL` | Your site URL, e.g. `https://savingsscout.com.au` |
| `RESEND_API_KEY` | *(optional, for emails)* from resend.com |
| `EMAIL_FROM` | *(optional)* e.g. `Savings Scout <alerts@yourdomain.com>`; the domain must be verified in Resend |
| `GEMINI_MODEL` | *(optional)* defaults to `gemini-flash-latest` |

3. Redeploy so the variables take effect.

> Vercel's free Hobby plan is for non-commercial use only. Once you add affiliate links or ads, Vercel requires the Pro plan.

### 3. First data load
The scheduled jobs (`vercel.json`) run every day at about 4:30 am, 5 am and 6:30 am Adelaide time. To load data straight away, open these in your browser, replacing `YOUR_SECRET`:

1. `https://YOUR-SITE/api/cron/ingest?secret=YOUR_SECRET`: takes about 1–2 minutes. It returns the number of banks and products loaded.
2. `https://YOUR-SITE/api/cron/analyze?secret=YOUR_SECRET`: runs Gemini for up to about 4.5 minutes. Repeat it until the response shows `"remaining": 0`. Until then, products use the rules-based interpretation.

Rate history and the "Rate changes" page fill in from the second daily run onwards.

## Running the business side

All of these are edited in the Supabase **Table Editor**:

- **`overrides`**: set `affiliate_url` on a product to send its "Go to bank" clicks through your affiliate link, or `hidden = true` to remove a product that's wrong.
- **`clicks`**: every outbound click to a bank. This is your evidence when you approach banks or affiliate networks.
- **`reports`**: "Spotted something wrong?" submissions from users.
- **`subscribers`**: alert sign-ups (double opt-in, unsubscribe link in every email).
- **`ingest_runs`**: a log of each job, including banks whose API failed.

## Local development

```bash
npm install
npm run dev        # http://localhost:3000, uses data/seed.json if no Supabase env
npm test           # tests built on real bank products
npm run seed       # refresh data/seed.json from live bank APIs
```

Copy `.env.example` to `.env.local` to run against Supabase locally.

To rename the site, edit `lib/site.ts`.

## Disclaimer
Factual comparison only, not financial advice. Before taking commissions, get advice on whether you need an Australian Financial Services Licence (or to be an authorised representative) for your exact setup.
