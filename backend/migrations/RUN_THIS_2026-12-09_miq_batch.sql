-- =============================================================================
-- MistletoeIQ articles: weekly batch with a timer (owner, 2026-12-09)
-- Every Saturday the miq-drafts job adds next week's articles as 'review', each
-- with planned_for (its Tuesday or Friday slot). Approving the batch in
-- Admin > MistletoeIQ articles sets publish_at = planned_for, so each article
-- goes live on its own at its time. checks holds the job's automated rule checks.
-- Safe to run more than once. Neither column is readable with the public key.
-- =============================================================================
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS planned_for timestamptz;
ALTER TABLE public.miq_articles ADD COLUMN IF NOT EXISTS checks text
  CHECK (checks IS NULL OR char_length(checks) <= 4000);
