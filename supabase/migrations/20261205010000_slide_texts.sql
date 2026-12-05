-- Text read from slides (PDF) and board/slide photos, one row per attachment.
-- Filled by process-lecture and cached like transcripts, so the AI tutor can quote
-- what was written on the board, not only what was said.
create table public.slide_texts (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);
create index on public.slide_texts (lecture_id);

alter table public.slide_texts enable row level security;
create policy "read own" on public.slide_texts for select using (user_id = auth.uid());
