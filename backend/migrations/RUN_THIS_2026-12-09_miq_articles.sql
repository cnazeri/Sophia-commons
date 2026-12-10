-- =============================================================================
-- MistletoeIQ articles, reviewed in Sophia Commons (Admin > MistletoeIQ articles)
-- 2026-12-09. Safe to run more than once.
-- Drafts arrive as 'review'. The admin publishes (now or on a date) or sends
-- them back ('returned') with a note. mistletoeiq.com reads only published rows
-- whose publish_at has passed, so a future publish_at is a scheduled article.
-- Each row has a private preview_token for the preview link on mistletoeiq.com.
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.miq_articles (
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
CREATE INDEX IF NOT EXISTS miq_articles_live_idx ON public.miq_articles (status, lang, publish_at DESC);

CREATE OR REPLACE FUNCTION public.miq_articles_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'published' AND NEW.publish_at IS NULL THEN NEW.publish_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS miq_articles_touch ON public.miq_articles;
CREATE TRIGGER miq_articles_touch BEFORE INSERT OR UPDATE ON public.miq_articles
  FOR EACH ROW EXECUTE FUNCTION public.miq_articles_touch();

ALTER TABLE public.miq_articles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS miq_read_live_or_admin ON public.miq_articles;
CREATE POLICY miq_read_live_or_admin ON public.miq_articles FOR SELECT
  USING ((status = 'published' AND publish_at <= now()) OR public.is_admin());
DROP POLICY IF EXISTS miq_admin_insert ON public.miq_articles;
CREATE POLICY miq_admin_insert ON public.miq_articles FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS miq_admin_update ON public.miq_articles;
CREATE POLICY miq_admin_update ON public.miq_articles FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS miq_admin_delete ON public.miq_articles;
CREATE POLICY miq_admin_delete ON public.miq_articles FOR DELETE TO authenticated
  USING (public.is_admin());

-- The public site never sees preview tokens.
REVOKE ALL ON public.miq_articles FROM anon;
GRANT SELECT (id, pair, lang, slug, kicker, title, excerpt, html, status, publish_at, created_at, updated_at)
  ON public.miq_articles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.miq_articles TO authenticated;

-- Preview link: anyone holding the token can read that one draft (like a private share link).
CREATE OR REPLACE FUNCTION public.miq_article_preview(p_token uuid)
RETURNS TABLE (html text, lang text, slug text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.html, a.lang, a.slug, a.status FROM public.miq_articles a WHERE a.preview_token = p_token;
$$;
REVOKE ALL ON FUNCTION public.miq_article_preview(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.miq_article_preview(uuid) TO anon, authenticated;
