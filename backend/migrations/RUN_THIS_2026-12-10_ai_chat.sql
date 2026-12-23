-- =============================================================================
-- AI chat in the app (design docs/superpowers/specs/2026-12-09-ai-chat-design.md), 2026-12-10.
-- Safe to run more than once. Not run yet: the owner runs it in the SQL editor.
-- Free accounts get 10 questions in total; paid accounts (RevenueCat entitlement "chat")
-- get 100 a calendar month (UTC; owner 2026-12-13, was 250). Only counts are kept, never questions or answers.
-- Both tables are read and written only by the service role (the ai-chat and
-- revenuecat-webhook edge functions): RLS on, no policies.
-- Check afterwards: supabase db query --linked -f tests/ai_chat_limits.sql
-- =============================================================================

create table if not exists public.sc_chat_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month   date not null default date_trunc('month', now() at time zone 'utc')::date,
  asked   integer not null default 0 check (asked >= 0),
  primary key (user_id, month)
);

create table if not exists public.sc_chat_members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  last_event text check (char_length(last_event) <= 40),
  updated_at timestamptz not null default now()
);

-- RevenueCat's own event time, so a late retry of an old event never overwrites a newer one.
alter table public.sc_chat_members add column if not exists event_ms bigint not null default 0;

alter table public.sc_chat_usage enable row level security;
alter table public.sc_chat_members enable row level security;
revoke all on public.sc_chat_usage from anon, authenticated;
revoke all on public.sc_chat_members from anon, authenticated;

create or replace function public.sc_chat_is_member(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.sc_chat_members m where m.user_id = uid and m.expires_at > now());
$$;

-- Take one question from the person's allowance. Returns how many are left after this one,
-- or -1 when none are left (nothing is counted then). paywall = false treats everyone as paid.
create or replace function public.sc_chat_take(uid uuid, paywall boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_month date := date_trunc('month', now() at time zone 'utc')::date;
  paid boolean := (not paywall) or public.sc_chat_is_member(uid);
  cap integer;
  used integer;
begin
  -- One question at a time per person, so two quick taps cannot both slip under the cap.
  perform pg_advisory_xact_lock(hashtext('sc_chat:' || uid::text));
  if paid then
    cap := 100;
    select coalesce(sum(u.asked), 0) into used from public.sc_chat_usage u where u.user_id = uid and u.month = this_month;
  else
    cap := 10;
    select coalesce(sum(u.asked), 0) into used from public.sc_chat_usage u where u.user_id = uid;
  end if;
  if used >= cap then
    return -1;
  end if;
  insert into public.sc_chat_usage (user_id, month, asked) values (uid, this_month, 1)
    on conflict (user_id, month) do update set asked = public.sc_chat_usage.asked + 1;
  return cap - used - 1;
end;
$$;

-- Give the question back when the answer failed, so it is not lost.
create or replace function public.sc_chat_refund(uid uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.sc_chat_usage set asked = greatest(asked - 1, 0)
  where user_id = uid and month = date_trunc('month', now() at time zone 'utc')::date;
$$;

-- The webhook's write: one row per account id, only when this event is not older than the saved one.
-- Ids that are not accounts here (sandbox testers, other projects) are skipped. Returns rows written.
create or replace function public.sc_chat_member_set(uids uuid[], expires timestamptz, ev text, ms bigint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  insert into public.sc_chat_members as m (user_id, expires_at, last_event, event_ms, updated_at)
  select u.id, expires, left(ev, 40), ms, now()
  from auth.users u where u.id = any (uids)
  on conflict (user_id) do update
    set expires_at = excluded.expires_at, last_event = excluded.last_event,
        event_ms = excluded.event_ms, updated_at = excluded.updated_at
    where m.event_ms <= excluded.event_ms;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.sc_chat_is_member(uuid) from public, anon, authenticated;
revoke all on function public.sc_chat_take(uuid, boolean) from public, anon, authenticated;
revoke all on function public.sc_chat_refund(uuid) from public, anon, authenticated;
grant execute on function public.sc_chat_is_member(uuid) to service_role;
grant execute on function public.sc_chat_take(uuid, boolean) to service_role;
grant execute on function public.sc_chat_refund(uuid) to service_role;
revoke all on function public.sc_chat_member_set(uuid[], timestamptz, text, bigint) from public, anon, authenticated;
grant execute on function public.sc_chat_member_set(uuid[], timestamptz, text, bigint) to service_role;
