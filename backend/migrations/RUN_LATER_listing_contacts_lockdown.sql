-- Step 2 of 2026-12-01 listing contacts (see RUN_THIS_2026-12-01_listing_contacts.sql). Run only once the app build
-- that reads contacts with listing_contact() is on most phones: older app builds ask for email and phone in their
-- directory list and would get an error.
-- Signed-out visitors can then read every listing column except email and phone; those come one listing at a time
-- from listing_contact(). Signed-in members and admins keep full read (an account needs a confirmed email).
revoke select on public.directory_entries from anon;
grant select (id, user_id, organization_name, description, category, website_url, location, country, tags, is_verified,
  status, created_at, updated_at, search_vector, address, latitude, longitude, city, region, badges, claimed_by,
  photo_url, photo_credit, facebook_url, slug) on public.directory_entries to anon;
