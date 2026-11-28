-- EarnHub missing features migration. Run after schema.sql and auto_timer_migration.sql.
alter table public.tasks add column if not exists ad_url text;
alter table public.tasks add column if not exists duration_seconds integer not null default 30 check (duration_seconds between 5 and 3600);
alter table public.tasks add column if not exists starts_at timestamptz;
alter table public.tasks add column if not exists ends_at timestamptz;
alter table public.tasks add column if not exists campaign_name text;

-- Replace timer start with campaign-window enforcement.
create or replace function public.start_task_timer(p_task_id uuid)
returns table(ends_at timestamptz)
language plpgsql security definer set search_path=public
as $$
declare v_duration integer; v_end timestamptz; v_today_start timestamptz; v_ads_today integer;
begin
 if auth.uid() is null then raise exception 'Please log in.'; end if;
 select s.ends_at into v_end from public.task_timer_sessions s where s.task_id=p_task_id and s.user_id=auth.uid();
 if found then return query select v_end; return; end if;
 v_today_start := (date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi');
 select count(*) into v_ads_today from public.task_timer_sessions s where s.user_id=auth.uid() and s.started_at >= v_today_start;
 if v_ads_today >= 10 then raise exception 'Daily limit reached. Come back after midnight Pakistan time.'; end if;
 select duration_seconds into v_duration from public.tasks where id=p_task_id and status='active' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now());
 if not found then raise exception 'Task is not available or its campaign is outside the active time window.'; end if;
 if exists(select 1 from public.task_completions where task_id=p_task_id and user_id=auth.uid()) then raise exception 'You have already completed this task.'; end if;
 insert into public.task_timer_sessions(task_id,user_id,ends_at) values(p_task_id,auth.uid(),now()+make_interval(secs=>v_duration));
 return query select now()+make_interval(secs=>v_duration);
end; $$;

-- Securely reserve funds when a withdrawal is requested.
create or replace function public.request_withdrawal(p_amount numeric,p_method text,p_details text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_balance numeric(12,2); v_id uuid;
begin
 if auth.uid() is null then raise exception 'Please log in.'; end if;
 if p_amount < 10 then raise exception 'Minimum withdrawal is $10 USD.'; end if;
 if length(trim(coalesce(p_method,'')))=0 or length(trim(coalesce(p_details,'')))=0 then raise exception 'Payment method and details are required.'; end if;
 select balance into v_balance from public.profiles where id=auth.uid() for update;
 if v_balance is null or v_balance < p_amount then raise exception 'Insufficient available balance.'; end if;
 update public.profiles set balance=balance-p_amount where id=auth.uid();
 insert into public.withdrawals(user_id,amount,payment_method,payment_details,status) values(auth.uid(),p_amount,p_method,p_details,'pending') returning id into v_id;
 return v_id;
end; $$;

create or replace function public.admin_review_withdrawal(p_withdrawal_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public
as $$
declare v_row public.withdrawals%rowtype;
begin
 if not public.is_admin() then raise exception 'Admin access required.'; end if;
 if p_status not in ('approved','rejected','paid') then raise exception 'Invalid withdrawal status.'; end if;
 select * into v_row from public.withdrawals where id=p_withdrawal_id for update;
 if not found then raise exception 'Withdrawal not found.'; end if;
 if p_status='paid' then
   if v_row.status <> 'approved' then raise exception 'Only approved withdrawals can be marked paid.'; end if;
   update public.withdrawals set status='paid' where id=p_withdrawal_id;
   return;
 end if;
 if v_row.status <> 'pending' then raise exception 'This withdrawal has already been reviewed.'; end if;
 update public.withdrawals set status=p_status where id=p_withdrawal_id;
 if p_status='rejected' then update public.profiles set balance=balance+v_row.amount where id=v_row.user_id; end if;
end; $$;
revoke all on function public.request_withdrawal(numeric,text,text) from public;
grant execute on function public.request_withdrawal(numeric,text,text) to authenticated;
revoke all on function public.admin_review_withdrawal(uuid,text) from public;
grant execute on function public.admin_review_withdrawal(uuid,text) to authenticated;
