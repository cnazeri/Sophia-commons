-- Harder to scrape (owner, 2026-12-07). Safe to re-run.
-- 1. A visitor can look up 60 listings' contact details an hour (by IP). The site's listing-page function passes a
--    private key and is not limited, so search engines still get each listing's phone in its page data.
-- 2. Step 2 of 2026-12-01 (was RUN_LATER_listing_contacts_lockdown.sql): signed-out visitors can no longer read email
--    and phone in bulk. Safe now: both app builds in store review (iOS 5, Android 12) read contacts one at a time,
--    and no older build was ever public.
-- 3. Three trap listings with made-up names, approved but shown nowhere (category 'reference', no place, no photo,
--    left out of the sitemap). If the names turn up on another site, the directory was copied.

-- 1. Per-visitor limit
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.contact_lookups (ip text, hour timestamptz, n int not null default 0, primary key (ip, hour));
create table if not exists private.settings (key text primary key, value text not null);

drop function if exists public.listing_contact(uuid);
create or replace function public.listing_contact(p_id uuid, p_key text default null)
returns table (email text, phone text)
language plpgsql volatile security definer set search_path = public, private as $$
declare v_ip text; v_n int;
begin
  if p_key is null or p_key is distinct from (select s.value from private.settings s where s.key = 'edge_contact_key') then
    v_ip := btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
    if v_ip <> '' then
      insert into private.contact_lookups as c (ip, hour, n) values (v_ip, date_trunc('hour', now()), 1)
        on conflict (ip, hour) do update set n = c.n + 1 returning c.n into v_n;
      if random() < 0.01 then delete from private.contact_lookups where hour < now() - interval '1 day'; end if;
      if v_n > 60 then return; end if;
    end if;
  end if;
  return query select d.email, d.phone from public.directory_entries d where d.id = p_id and d.status = 'approved';
end $$;
revoke all on function public.listing_contact(uuid, text) from public;
grant execute on function public.listing_contact(uuid, text) to anon, authenticated;

-- 2. No bulk read of email and phone for signed-out visitors
revoke select on public.directory_entries from anon;
grant select (id, user_id, organization_name, description, category, website_url, location, country, tags, is_verified,
  status, created_at, updated_at, search_vector, address, latitude, longitude, city, region, badges, claimed_by,
  photo_url, photo_credit, facebook_url, slug) on public.directory_entries to anon;

-- 3. Trap listings
insert into public.directory_entries (organization_name, description, category, status, tags, badges)
select v.name, v.name, 'reference', 'approved', '{}', '{}'
from (values ('Ostrevan Lindqvarth Kreis'), ('Maelorin Thistvade Hof'), ('Brennick Orvaldsen Stiftung')) v(name)
where not exists (select 1 from public.directory_entries d where d.organization_name = v.name);
