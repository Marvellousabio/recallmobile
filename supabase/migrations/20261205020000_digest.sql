-- Weekly email digest.
-- Review history stays on the phone, so the app uploads a small snapshot of this
-- week's numbers on each sync; the `digest` function emails it once a week.

create table public.study_stats (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  email_digest boolean not null default true,   -- student can turn it off on the Me tab
  stats jsonb not null,                         -- { streak, reviewsWeek, retention, due, lecturesWeek, quizAccuracy }
  updated_at timestamptz not null default now()
);
alter table public.study_stats enable row level security;
create policy "own stats" on public.study_stats for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- One email per student per week, even if the job runs twice.
create table public.digest_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  week text not null,                           -- ISO week 'YYYY-WW', Africa/Lagos
  sent_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.digest_log enable row level security;
