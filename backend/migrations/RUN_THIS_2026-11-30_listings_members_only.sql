-- Listings come from members (owner, 2026-11-30: "The signup should be to create an account. Then create a listing").
-- A suggested listing now needs a signed-in account, and the queue records which account sent it, so the owner
-- can follow up through the member's account email. Earlier submissions keep submitted_by empty.
-- Run in the Supabase SQL editor (or: supabase db query --linked -f <this file>).

alter table public.listings_pending
  add column if not exists submitted_by uuid default auth.uid() references auth.users (id) on delete set null;

drop policy if exists "listings_pending: anyone insert" on public.listings_pending;
drop policy if exists "listings_pending: members insert own" on public.listings_pending;
create policy "listings_pending: members insert own" on public.listings_pending
  for insert to authenticated with check (submitted_by = auth.uid());

revoke insert on public.listings_pending from anon;
