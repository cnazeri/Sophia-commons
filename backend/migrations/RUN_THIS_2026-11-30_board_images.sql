-- Board posts can carry one picture (owner, 2026-11-30: "the app should allow for images to be uploaded to the post").
-- The picture is uploaded first to the existing post-images bucket, in the member's own folder (that bucket's policies
-- already limit members to their own folder, jpg/png/webp, 5 MB), and the post keeps its public address.
-- Additive: one nullable column; existing posts are unchanged.
-- Run in the Supabase SQL editor (or: supabase db query --linked -f <this file>).

alter table public.board_posts add column if not exists image_url text;

alter table public.board_posts drop constraint if exists board_posts_image_url_check;
alter table public.board_posts add constraint board_posts_image_url_check check (
  image_url is null
  or (image_url like 'https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/post-images/%' and char_length(image_url) <= 400)
);

-- Only a picture from the poster's own folder: the insert trigger that already sets user_id and username checks it
create or replace function public.board_set_username() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.username := coalesce(nullif((select p.username from public.profiles p where p.id = auth.uid()), ''), 'Member');
  if tg_table_name = 'board_posts' and new.image_url is not null
     and new.image_url not like 'https://bnrvgitzbpocratvszgk.supabase.co/storage/v1/object/public/post-images/' || auth.uid()::text || '/%' then
    raise exception 'board post picture must be in your own folder';
  end if;
  return new;
end $$;
