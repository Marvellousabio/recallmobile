-- Tests/exams/assignments the lecturer announced, found when a lecture is processed.
alter table public.lecture_ai add column if not exists announcements jsonb not null default '[]';

-- Free tier: live class explanations for 10 lectures / month (one unit per lecture).
create or replace function public.plan_limits() returns jsonb
language sql immutable as $$ select '{"lecture": 10, "tutor": 30, "grade": 40, "live": 10}'::jsonb $$;
