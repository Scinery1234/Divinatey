-- Divinatey: usage counts for the password-protected paid preview (/preview).
-- Run after 0001–0006 in the Supabase SQL editor.
-- One row per UTC day and feature (interpret, chat, chart, chart-reading, …),
-- plus 'unlock' (correct password), 'unlock_failed' and 'visitor' (a device's
-- first preview request of the day). Counts only: no IPs, accounts or content.
create table if not exists public.preview_usage (
  day date not null,
  kind text not null,
  count bigint not null default 0,
  primary key (day, kind)
);

create or replace function public.bump_preview_usage(d date, k text)
returns void language sql security definer set search_path = '' as $$
  insert into public.preview_usage (day, kind, count) values (d, k, 1)
  on conflict (day, kind) do update set count = public.preview_usage.count + 1;
$$;
revoke execute on function public.bump_preview_usage(date, text) from public, anon, authenticated;

-- Server only (service role): no policies.
alter table public.preview_usage enable row level security;
