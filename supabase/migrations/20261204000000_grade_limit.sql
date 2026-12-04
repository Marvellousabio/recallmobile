-- Free tier: 40 AI-graded recall answers / month ("explain it back").
create or replace function public.plan_limits() returns jsonb
language sql immutable as $$ select '{"lecture": 10, "tutor": 30, "grade": 40}'::jsonb $$;
