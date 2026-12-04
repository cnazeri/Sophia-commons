-- X posts can be deleted from Admin > X posts (owner, 2026-12-03: "there should be a delete button").
-- A deleted post keeps its row with status 'deleted', so the Reel auto-poster (automation/x_post.py, which skips
-- Reels that already have a row) never posts the same Reel again, and the home page stops showing it.
alter table public.x_posts drop constraint if exists x_posts_status_check;
alter table public.x_posts add constraint x_posts_status_check check (status in ('draft', 'posting', 'posted', 'deleted'));
