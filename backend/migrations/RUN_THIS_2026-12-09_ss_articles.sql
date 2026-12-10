-- =============================================================================
-- Spiritual Science articles, reviewed in Sophia Commons (Admin > Spiritual Science articles)
-- 2026-12-09. Safe to run more than once. Not run yet: the owner runs it in the SQL editor.
-- Same design as miq_articles (RUN_THIS_2026-12-09_miq_articles.sql, _miq_batch.sql and
-- _miq_reddit.sql folded into one file), for the blog of spiritualscience.app.
-- Drafts arrive as 'review'. The admin publishes (now, on a date, or at planned_for) or sends
-- them back ('returned') with a note. spiritualscience.app reads only published rows whose
-- publish_at has passed, so a future publish_at is a scheduled article.
-- Each row has a private preview_token for the preview link on spiritualscience.app.
-- The monthly ss-drafts job (automation/ss_drafts.py) adds next month's articles with
-- planned_for (Tuesday and Friday, 6:00 am Pacific), its rule checks in `checks`, and a
-- Reddit draft on the English row. None of planned_for, checks, review_note, preview_token
-- or the reddit_* columns is readable with the public key.
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.ss_articles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pair           text NOT NULL CHECK (pair ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  lang           text NOT NULL CHECK (lang IN ('en', 'de')),
  slug           text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 120),
  kicker         text CHECK (kicker IS NULL OR char_length(kicker) <= 40),
  title          text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  excerpt        text CHECK (excerpt IS NULL OR char_length(excerpt) <= 300),
  html           text NOT NULL CHECK (char_length(html) BETWEEN 200 AND 400000),
  status         text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'returned', 'published')),
  review_note    text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  publish_at     timestamptz,
  preview_token  uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lang, slug)
);
-- Columns the MIQ batch and Reddit migrations added later (kept as ADD COLUMN IF NOT EXISTS
-- so the file stays safe to run again if the table was created by an earlier version).
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS planned_for timestamptz;
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS checks text
  CHECK (checks IS NULL OR char_length(checks) <= 4000);
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS reddit_title text
  CHECK (reddit_title IS NULL OR char_length(reddit_title) <= 300);
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS reddit_body text
  CHECK (reddit_body IS NULL OR char_length(reddit_body) <= 10000);
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS reddit_planned_for timestamptz;
ALTER TABLE public.ss_articles ADD COLUMN IF NOT EXISTS reddit_posted_at timestamptz;

CREATE INDEX IF NOT EXISTS ss_articles_live_idx ON public.ss_articles (status, lang, publish_at DESC);

CREATE OR REPLACE FUNCTION public.ss_articles_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'published' AND NEW.publish_at IS NULL THEN NEW.publish_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ss_articles_touch ON public.ss_articles;
CREATE TRIGGER ss_articles_touch BEFORE INSERT OR UPDATE ON public.ss_articles
  FOR EACH ROW EXECUTE FUNCTION public.ss_articles_touch();

ALTER TABLE public.ss_articles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ss_read_live_or_admin ON public.ss_articles;
CREATE POLICY ss_read_live_or_admin ON public.ss_articles FOR SELECT
  USING ((status = 'published' AND publish_at <= now()) OR public.is_admin());
DROP POLICY IF EXISTS ss_admin_insert ON public.ss_articles;
CREATE POLICY ss_admin_insert ON public.ss_articles FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS ss_admin_update ON public.ss_articles;
CREATE POLICY ss_admin_update ON public.ss_articles FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS ss_admin_delete ON public.ss_articles;
CREATE POLICY ss_admin_delete ON public.ss_articles FOR DELETE TO authenticated
  USING (public.is_admin());

-- The public site never sees preview tokens, review notes, checks, plans or Reddit drafts.
REVOKE ALL ON public.ss_articles FROM anon;
GRANT SELECT (id, pair, lang, slug, kicker, title, excerpt, html, status, publish_at, created_at, updated_at)
  ON public.ss_articles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ss_articles TO authenticated;

-- Preview link: anyone holding the token can read that one draft (like a private share link).
CREATE OR REPLACE FUNCTION public.ss_article_preview(p_token uuid)
RETURNS TABLE (html text, lang text, slug text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.html, a.lang, a.slug, a.status FROM public.ss_articles a WHERE a.preview_token = p_token;
$$;
REVOKE ALL ON FUNCTION public.ss_article_preview(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.ss_article_preview(uuid) TO anon, authenticated;
