-- The original ai_usage check only allowed 'lecture' and 'tutor', so consume_ai('grade' | 'live')
-- failed its insert and the grade-recall / live-explain functions always returned 503.
-- Allow every kind in plan_limits(), and report all of them on the Premium screen.

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('lecture', 'tutor', 'grade', 'live'));

/** Unknown kinds are refused instead of being counted against a null limit. */
create or replace function public.consume_ai(p_kind text, p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  m text := current_month();
  lim int := (plan_limits() ->> p_kind)::int;
  used int;
begin
  if uid is null or lim is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  if exists (select 1 from ai_usage where user_id = uid and kind = p_kind and ref_id = p_ref and month = m) then
    return true;
  end if;
  if not exists (select 1 from subscriptions where user_id = uid and premium_until > now()) then
    select count(*) into used from ai_usage where user_id = uid and kind = p_kind and month = m;
    if used >= lim then return false; end if;
  end if;
  insert into ai_usage (user_id, kind, ref_id, month) values (uid, p_kind, p_ref, m);
  return true;
end $$;

create or replace function public.my_plan() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'premium_until', (select premium_until from subscriptions where user_id = auth.uid() and premium_until > now()),
    'month', current_month(),
    'used', (
      select jsonb_object_agg(k, (select count(*) from ai_usage
        where user_id = auth.uid() and month = current_month() and kind = k))
      from jsonb_object_keys(plan_limits()) as k
    ),
    'limits', plan_limits()
  )
$$;
