-- Contact details one listing at a time (owner, 2026-12-01: make the site harder to scrape).
-- A scraper could read every listing's email and phone in five requests with the public key. Step 1 (this file,
-- additive): the site and app stop reading email/phone in bulk and ask for one listing's details with
-- listing_contact(id) when a visitor taps "Show email" or "Show phone"; has_email/has_phone tell them whether to
-- offer the buttons, and description_short keeps category pages small.
-- Step 2 (RUN_LATER_listing_contacts_lockdown.sql) removes anonymous bulk read of email and phone once the app
-- version that uses listing_contact is on most phones.

-- Email and phone of one approved listing
create or replace function public.listing_contact(p_id uuid)
returns table (email text, phone text)
language sql stable security definer set search_path = public as $$
  select d.email, d.phone from public.directory_entries d where d.id = p_id and d.status = 'approved';
$$;
revoke all on function public.listing_contact(uuid) from public;
grant execute on function public.listing_contact(uuid) to anon, authenticated;

-- Whether a listing has an email or phone, without the details (so the page knows which buttons to offer)
create or replace function public.listing_contact_flags(p_id uuid)
returns table (has_email boolean, has_phone boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(btrim(d.email), '') <> '', coalesce(btrim(d.phone), '') <> ''
  from public.directory_entries d where d.id = p_id and d.status = 'approved';
$$;
revoke all on function public.listing_contact_flags(uuid) from public;
grant execute on function public.listing_contact_flags(uuid) to anon, authenticated;

-- The list on category pages: approved listings with a short description and no contact details. About a tenth of
-- the size of the full rows (a Waldorf category page loaded 2.2 MB).
drop function if exists public.has_email(public.directory_entries);
drop function if exists public.has_phone(public.directory_entries);
drop function if exists public.description_short(public.directory_entries);
create or replace view public.directory_cards as
  select id, slug, organization_name, left(description, 240) as description, location, city, country, category,
         is_verified, tags, latitude, longitude, badges, photo_url, website_url
  from public.directory_entries where status = 'approved';
grant select on public.directory_cards to anon, authenticated;
