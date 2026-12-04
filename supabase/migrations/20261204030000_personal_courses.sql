-- Personal learning goals live in courses with kind = 'personal' and an optional daily focus target.
alter table public.courses add column if not exists kind text not null default 'course';
alter table public.courses add column if not exists daily_target_min integer;
