-- Divinaity: personal years bought without an account.
-- Run after 0001–0009 in the Supabase SQL editor.
-- The same as personal_years, without an owner: whoever holds the private link made
-- for the order can open it. key is the order's own random id; on its own it opens
-- nothing, because the link also carries the server's signature of it.
-- person and data are sealed by the server when CHART_ENCRYPTION_KEY is set.
-- Orders nobody paid for are removed after 30 days.
create table if not exists public.guest_years (
  key text primary key,
  year smallint not null,
  person jsonb not null,
  data jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.guest_years enable row level security;   -- server only: no policies
revoke all on public.guest_years from anon, authenticated;
