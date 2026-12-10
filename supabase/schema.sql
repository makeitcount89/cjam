-- Savings Scout schema. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- All access is server-side with the service role key; RLS is on with no public policies.

create table if not exists brands (
  id text primary key,
  name text not null,
  slug text not null unique,
  logo text,
  base_uri text,
  product_count int not null default 0,
  last_ok_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists products (
  id text primary key,                 -- brandId:productId
  brand_id text not null references brands(id) on delete cascade,
  product_id text not null,
  slug text not null,
  name text not null,
  description text,
  url text,
  raw jsonb not null,                  -- bank's full product detail
  interp_key text not null,            -- fingerprint of rate-relevant data
  rate_sig jsonb,                      -- for change detection
  model jsonb not null,                -- normalised rate model used by the site
  max_rate numeric,
  ongoing_rate numeric,
  base_rate numeric,
  last_updated timestamptz,            -- as reported by the bank
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  active boolean not null default true,
  unique (brand_id, slug)
);
create index if not exists products_active_idx on products (active);
create index if not exists products_interp_idx on products (interp_key);

-- Cached Gemini interpretations, keyed by the product fingerprint.
create table if not exists analyses (
  interp_key text primary key,
  interp jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

create table if not exists rate_snapshots (
  product_id text not null references products(id) on delete cascade,
  day date not null,
  max_rate numeric,
  ongoing_rate numeric,
  base_rate numeric,
  primary key (product_id, day)
);

create table if not exists rate_changes (
  id bigserial primary key,
  product_id text not null references products(id) on delete cascade,
  detected_at timestamptz not null default now(),
  old_max numeric,
  new_max numeric,
  old_ongoing numeric,
  new_ongoing numeric,
  details jsonb
);
create index if not exists rate_changes_detected_idx on rate_changes (detected_at desc);

create table if not exists subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  profile jsonb not null,
  current_product_id text,
  token text not null unique,
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  last_best jsonb,
  last_alert_at timestamptz
);

-- Manual controls: hide a product or attach an affiliate link (edit in the Supabase table editor).
create table if not exists overrides (
  product_id text primary key references products(id) on delete cascade,
  hidden boolean not null default false,
  affiliate_url text,
  note text
);

create table if not exists clicks (
  id bigserial primary key,
  product_id text not null,
  created_at timestamptz not null default now(),
  referrer text
);

create table if not exists reports (
  id bigserial primary key,
  product_id text,
  message text not null,
  email text,
  created_at timestamptz not null default now(),
  resolved boolean not null default false
);

create table if not exists ingest_runs (
  id bigserial primary key,
  kind text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  stats jsonb
);

alter table brands enable row level security;
alter table products enable row level security;
alter table analyses enable row level security;
alter table rate_snapshots enable row level security;
alter table rate_changes enable row level security;
alter table subscribers enable row level security;
alter table overrides enable row level security;
alter table clicks enable row level security;
alter table reports enable row level security;
alter table ingest_runs enable row level security;
