-- EarnHub starter schema (run once in Supabase SQL Editor)
create extension if not exists pgcrypto;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text,
 role text not null default 'user' check (role in ('user','admin')),
 balance numeric(12,2) not null default 0 check (balance >= 0),
 created_at timestamptz not null default now()
);
create table if not exists public.tasks (
 id uuid primary key default gen_random_uuid(),
 title text not null,
 description text default '',
 reward numeric(12,2) not null default 0 check (reward >= 0),
 status text not null default 'active' check (status in ('active','paused','deleted')),
 created_at timestamptz not null default now()
);
create table if not exists public.task_completions (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references public.tasks(id),
 user_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 unique(task_id,user_id)
);
create table if not exists public.withdrawals (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 amount numeric(12,2) not null check (amount > 0),
 payment_method text not null,
 payment_details text not null,
 status text not null default 'pending' check (status in ('pending','approved','rejected','paid')),
 created_at timestamptz not null default now()
);
create table if not exists public.activity_events (
 id bigint generated always as identity primary key,
 user_id uuid references public.profiles(id) on delete set null,
 event_type text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists (select 1 from public.profiles where id=auth.uid() and role='admin'); $$;

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_completions enable row level security;
alter table public.withdrawals enable row level security;
alter table public.activity_events enable row level security;

drop policy if exists "profile own read" on public.profiles;
create policy "profile own read" on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
drop policy if exists "tasks public read" on public.tasks;
create policy "tasks public read" on public.tasks for select to authenticated using (status='active' or public.is_admin());
drop policy if exists "admin task insert" on public.tasks;
create policy "admin task insert" on public.tasks for insert to authenticated with check (public.is_admin());
drop policy if exists "admin task update" on public.tasks;
create policy "admin task update" on public.tasks for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "completion own read" on public.task_completions;
create policy "completion own read" on public.task_completions for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists "completion own insert" on public.task_completions;
create policy "completion own insert" on public.task_completions for insert to authenticated with check (user_id=auth.uid() and status='pending');
drop policy if exists "admin completion update" on public.task_completions;
create policy "admin completion update" on public.task_completions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "withdraw own read" on public.withdrawals;
create policy "withdraw own read" on public.withdrawals for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists "withdraw own insert" on public.withdrawals;
create policy "withdraw own insert" on public.withdrawals for insert to authenticated with check (user_id=auth.uid() and status='pending');
drop policy if exists "admin withdraw update" on public.withdrawals;
create policy "admin withdraw update" on public.withdrawals for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "activity own read" on public.activity_events;
create policy "activity own read" on public.activity_events for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists "activity own insert" on public.activity_events;
create policy "activity own insert" on public.activity_events for insert to authenticated with check (user_id=auth.uid() or user_id is null);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$ begin
 insert into public.profiles(id,full_name) values(new.id, coalesce(new.raw_user_meta_data->>'full_name',''));
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
