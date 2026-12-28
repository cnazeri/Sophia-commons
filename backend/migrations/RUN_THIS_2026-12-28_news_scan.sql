-- News scan status and directory news feeds (owner, 2026-12-28).
-- 1. news_scan_runs: one row per daily news scan (automation/news_roundup.py writes it, news_review.py adds
--    what was published or rejected). Admin > News queue shows the last 7 runs, so a failed scan is visible.
-- 2. directory_feeds: the news feed (RSS or Atom) of a listing's own website, found by
--    automation/find_directory_feeds.py. The daily scan reads these too. Admin only; visitors never read either table.

create table if not exists public.news_scan_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  found int not null default 0,              -- new stories filed as pending
  from_directory int not null default 0,     -- of those, from listings' own websites
  sources_ok int not null default 0,
  sources_failed int not null default 0,
  failures jsonb not null default '[]'::jsonb,   -- ["Google News: Waldorf: HTTP 503", ...]
  published int,                             -- filled in by the review step
  rejected int
);
create index if not exists news_scan_runs_ran_at_idx on public.news_scan_runs (ran_at desc);
alter table public.news_scan_runs enable row level security;
revoke all on public.news_scan_runs from anon;
grant select on public.news_scan_runs to authenticated;
drop policy if exists "news_scan_runs: admin read" on public.news_scan_runs;
create policy "news_scan_runs: admin read" on public.news_scan_runs for select to authenticated using (is_admin());

create table if not exists public.directory_feeds (
  entry_id uuid primary key references public.directory_entries(id) on delete cascade,
  feed_url text not null check (feed_url ~* '^https?://' and length(feed_url) <= 500),
  found_at timestamptz not null default now(),
  last_ok_at timestamptz,
  fail_count int not null default 0,
  active boolean not null default true       -- false: skip this feed (the admin or the scan turned it off)
);
alter table public.directory_feeds enable row level security;
revoke all on public.directory_feeds from anon;
grant select on public.directory_feeds to authenticated;
drop policy if exists "directory_feeds: admin read" on public.directory_feeds;
create policy "directory_feeds: admin read" on public.directory_feeds for select to authenticated using (is_admin());
