-- Listing addresses: fix accented letters (2026-12-03). The letter lists in directory_entries_set_slug() were one
-- letter out of step after "o", so u-acute became "o", n-tilde "u", c-cedilla "n" (Peru -> "pero", Espanola ->
-- "espauola"). The lists below are the same length and line up; a few more letters (Polish, Hungarian, Turkish)
-- are added. Then the 27 medical associations added today get clean addresses. Older slugs are left alone, so
-- links already shared keep working. Applied with the Supabase connection on 2026-12-03.

create or replace function public.listing_slug_base(name text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(trim(both '-' from left(trim(both '-' from regexp_replace(
    translate(
      replace(replace(replace(replace(replace(lower(coalesce(name, '')), 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'), 'ø', 'o'), '&', ' and '),
      'áàâäãåāąéèêëēęíìîïıóòôöõōőúùûüūűñńçćčýÿšśžźżřěůňťďľĺłğş',
      'aaaaaaaaeeeeeeiiiiiooooooouuuuuunncccyysszzzreuntdlllgs'),
    '[^a-z0-9]+', '-', 'g')), 60)), ''), '')
$$;

create or replace function public.directory_entries_set_slug()
returns trigger language plpgsql set search_path = public as $$
declare base text;
begin
  if tg_op = 'UPDATE' then
    new.slug := coalesce(old.slug, new.slug);   -- set once, then never changed
    if new.slug is not null then return new; end if;
  end if;
  if new.slug is null then
    base := public.listing_slug_base(new.organization_name);
    if length(base) < 3 then base := 'listing'; end if;
    new.slug := base || '-' || left(replace(new.id::text, '-', ''), 6);
  end if;
  return new;
end $$;

-- The 27 associations from RUN_THIS_2026-12-03_medical_associations.sql: give them clean addresses.
-- The trigger keeps slugs fixed on update, so it is switched off for this one statement.
alter table public.directory_entries disable trigger directory_entries_set_slug;
update public.directory_entries d
set slug = public.listing_slug_base(d.organization_name) || '-' || left(replace(d.id::text, '-', ''), 6)
where d.category = 'medicine' and d.created_at = timestamptz '2026-12-04 03:31:14.805431+00'   -- the 27, added in one statement
  and d.slug is distinct from public.listing_slug_base(d.organization_name) || '-' || left(replace(d.id::text, '-', ''), 6);
alter table public.directory_entries enable trigger directory_entries_set_slug;
