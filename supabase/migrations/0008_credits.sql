-- Divinaity: credits ($5 bundles) and monthly allowances for subscribers.
-- Run after 0001–0007 in the Supabase SQL editor.
--
-- A $5 bundle adds 20 credits: a reading uses 4, a question uses 1.
-- credits_bought counts every credit ever bought, so an account that has paid
-- keeps its saved charts after the credits run out.

alter table public.profiles
  add column if not exists credits integer not null default 0 check (credits >= 0),
  add column if not exists credits_bought integer not null default 0 check (credits_bought >= 0);

-- Extra questions bought under the old pricing ($5 each) become a bundle each.
update public.profiles
  set credits = credits + extra_questions * 20, credits_bought = credits_bought + extra_questions * 20, extra_questions = 0
  where extra_questions > 0;

-- account_usage also keeps subscribers' monthly counts: week_start holds the
-- first day of the month for these kinds.
--   'reading':  one row per draw, chart reading or partner reading (key: what was read)
--   'question': one row per question (key is random)
alter table public.account_usage drop constraint if exists account_usage_kind_check;
alter table public.account_usage add constraint account_usage_kind_check
  check (kind in ('chat', 'chart_reading', 'reading', 'question'));

-- Uses n credits if the account has that many. Returns the credits left, or -1.
create or replace function public.spend_credits(uid uuid, n integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare left_over integer;
begin
  update public.profiles set credits = credits - n
    where id = uid and credits >= n
    returning credits into left_over;
  return coalesce(left_over, -1);
end;
$$;

create or replace function public.add_credits(uid uuid, n integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set credits = credits + n, credits_bought = credits_bought + n where id = uid;
end;
$$;

revoke execute on function public.spend_credits(uuid, integer) from public, anon, authenticated;
revoke execute on function public.add_credits(uuid, integer) from public, anon, authenticated;
