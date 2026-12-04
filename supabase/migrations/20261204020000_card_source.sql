-- Where each flashcard was taught: { asset_id, at_sec, page } (null when only from notes).
alter table public.cards add column if not exists source jsonb;
