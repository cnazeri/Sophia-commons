-- Living profiles on the Profiles page (owner, 2026-11-30: "instead of focusing on the dead we will have living and
-- passed Anthroposophists and Christian Community members"). A member makes their own profile from their account;
-- it shows publicly only after an admin approves it. Any edit by the member sends it back for review.
-- Passed members stay in memorials / memorials_pending as before.

CREATE TABLE IF NOT EXISTS public.member_profiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  role        text CHECK (role IS NULL OR char_length(role) <= 160),          -- e.g. "Class teacher", "Priest"
  community   text NOT NULL DEFAULT 'anthroposophy'
              CHECK (community IN ('anthroposophy', 'christian_community', 'both')),
  location    text CHECK (location IS NULL OR char_length(location) <= 120),
  bio         text NOT NULL CHECK (char_length(bio) BETWEEN 20 AND 2000),
  photo_url   text CHECK (photo_url IS NULL OR (photo_url ~ '^https://' AND char_length(photo_url) <= 500)),
  website     text CHECK (website IS NULL OR (website ~ '^https?://' AND char_length(website) <= 300)),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

ALTER TABLE public.member_profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.member_profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_profiles TO authenticated;

-- Everyone sees approved profiles; a member sees their own; admins see all
DROP POLICY IF EXISTS "member_profiles: read approved" ON public.member_profiles;
CREATE POLICY "member_profiles: read approved"
  ON public.member_profiles FOR SELECT
  TO anon, authenticated
  USING (status = 'approved' OR user_id = auth.uid() OR public.is_admin());

-- A member creates only their own, and it starts as pending
DROP POLICY IF EXISTS "member_profiles: own insert" ON public.member_profiles;
CREATE POLICY "member_profiles: own insert"
  ON public.member_profiles FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending' AND reviewed_at IS NULL);

-- A member edits only their own, and the edit goes back to pending
DROP POLICY IF EXISTS "member_profiles: own update" ON public.member_profiles;
CREATE POLICY "member_profiles: own update"
  ON public.member_profiles FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "member_profiles: admin update" ON public.member_profiles;
CREATE POLICY "member_profiles: admin update"
  ON public.member_profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin());

-- A member can take their profile down at any time; admins too
DROP POLICY IF EXISTS "member_profiles: own or admin delete" ON public.member_profiles;
CREATE POLICY "member_profiles: own or admin delete"
  ON public.member_profiles FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- updated_at on every change
CREATE OR REPLACE FUNCTION public.member_profiles_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS member_profiles_touch ON public.member_profiles;
CREATE TRIGGER member_profiles_touch BEFORE UPDATE ON public.member_profiles
  FOR EACH ROW EXECUTE FUNCTION public.member_profiles_touch();

CREATE INDEX IF NOT EXISTS member_profiles_status_idx ON public.member_profiles (status, full_name);

-- Check: expect 1
select count(*) as member_profiles_table from information_schema.tables
where table_schema = 'public' and table_name = 'member_profiles';
