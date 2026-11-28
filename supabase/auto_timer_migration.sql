-- Run this migration in Supabase SQL Editor after uploading the updated app.
alter table public.tasks add column if not exists ad_url text;
alter table public.tasks add column if not exists duration_seconds integer not null default 30 check (duration_seconds between 5 and 3600);

create table if not exists public.task_timer_sessions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  finished_at timestamptz,
  unique(task_id,user_id)
);
alter table public.task_timer_sessions enable row level security;
drop policy if exists "timer own read" on public.task_timer_sessions;
create policy "timer own read" on public.task_timer_sessions for select to authenticated using (user_id=auth.uid() or public.is_admin());

create or replace function public.start_task_timer(p_task_id uuid)
returns table(ends_at timestamptz)
language plpgsql security definer set search_path=public
as $$
declare
  v_duration integer;
  v_end timestamptz;
  v_today_start timestamptz;
  v_ads_today integer;
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;

  -- Return an already-created timer session instead of counting it twice.
  select s.ends_at into v_end
  from public.task_timer_sessions s
  where s.task_id=p_task_id and s.user_id=auth.uid();
  if found then
    return query select v_end;
    return;
  end if;

  -- Daily limit resets at midnight Pakistan time.
  v_today_start := (date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi');
  select count(*) into v_ads_today
  from public.task_timer_sessions s
  where s.user_id=auth.uid() and s.started_at >= v_today_start;
  if v_ads_today >= 10 then
    raise exception 'Daily limit reached. You can complete only 10 ads per day. Come back after midnight Pakistan time.';
  end if;

  select duration_seconds into v_duration
  from public.tasks where id=p_task_id and status='active';
  if not found then raise exception 'Task is not available.'; end if;
  if exists(select 1 from public.task_completions where task_id=p_task_id and user_id=auth.uid()) then
    raise exception 'You have already completed this task.';
  end if;

  insert into public.task_timer_sessions(task_id,user_id,ends_at)
  values(p_task_id,auth.uid(),now()+make_interval(secs=>v_duration));
  return query select now()+make_interval(secs=>v_duration);
end; $$;

create or replace function public.finish_task_timer(p_task_id uuid)
returns void
language plpgsql security definer set search_path=public
as $$
declare v_reward numeric(12,2);
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;
  if not exists(select 1 from public.task_timer_sessions where task_id=p_task_id and user_id=auth.uid() and ends_at<=now()) then
    raise exception 'Timer has not finished yet.';
  end if;
  select reward into v_reward from public.tasks where id=p_task_id and status='active';
  if not found then raise exception 'Task is no longer active.'; end if;
  insert into public.task_completions(task_id,user_id,status)
  values(p_task_id,auth.uid(),'approved') on conflict(task_id,user_id) do nothing;
  if found then update public.profiles set balance=balance+v_reward where id=auth.uid(); end if;
  update public.task_timer_sessions set finished_at=now() where task_id=p_task_id and user_id=auth.uid() and finished_at is null;
end; $$;
revoke all on function public.start_task_timer(uuid) from public;
revoke all on function public.finish_task_timer(uuid) from public;
grant execute on function public.start_task_timer(uuid) to authenticated;
grant execute on function public.finish_task_timer(uuid) to authenticated;


-- Enforce the $10 minimum even if a user bypasses the website form.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'withdrawals_minimum_10_usd'
      and conrelid = 'public.withdrawals'::regclass
  ) then
    alter table public.withdrawals
      add constraint withdrawals_minimum_10_usd check (amount >= 10);
  end if;
end $$;
