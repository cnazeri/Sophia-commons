-- =============================================================================
-- MistletoeIQ articles: Reddit drafts (owner, 2026-12-09)
-- The Saturday job writes a Reddit version of each article (on the English row).
-- Reddit posts go out once a week (rule 10): reddit_planned_for is the suggested
-- Wednesday. The owner posts by hand and clicks "Mark as posted". Nothing here
-- posts to Reddit. None of these columns is readable with the public key.
-- Safe to run more than once.
-- =============================================================================
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS reddit_title text
  CHECK (reddit_title IS NULL OR char_length(reddit_title) <= 300);
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS reddit_body text
  CHECK (reddit_body IS NULL OR char_length(reddit_body) <= 10000);
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS reddit_planned_for timestamptz;
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS reddit_posted_at timestamptz;
