-- Divinaity: personal years (/forecast/you), bought once for US$3 each.
-- Run after 0001–0008 in the Supabase SQL editor.
-- key: a keyed hash of the account and the birth details the year is for.
-- person: the birth details (coordinates rounded to about 1 km, no place name), and
-- data: the written year. Both are sealed by the server when CHART_ENCRYPTION_KEY is set.
-- paid_at stays empty until Stripe says the payment went through. Orders nobody
-- paid for are removed after 30 days.
create table if not exists public.personal_years (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  year smallint not null,
  person jsonb not null,
  data jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.personal_years enable row level security;   -- server only: no policies
