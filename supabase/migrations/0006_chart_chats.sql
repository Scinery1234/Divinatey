-- Divinatey: chart and partner-reading chats kept for paid accounts.
-- Run after 0001–0005 in the Supabase SQL editor.
-- key: a hash of the chart (and partner) the chat is about.
-- data: {chart, partner, role, title, system, kind, messages}, sealed by the
-- server when CHART_ENCRYPTION_KEY is set.
create table if not exists public.chart_chats (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index if not exists chart_chats_recent on public.chart_chats (user_id, updated_at desc);
alter table public.chart_chats enable row level security;   -- server only: no policies
