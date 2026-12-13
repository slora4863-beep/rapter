create table if not exists public.profile_search_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  searched_profile_id uuid not null references public.profiles(id) on delete cascade,
  searched_at timestamptz not null default now(),
  primary key (user_id, searched_profile_id),
  constraint profile_search_history_no_self check (user_id <> searched_profile_id)
);

create index if not exists profile_search_history_recent_idx
on public.profile_search_history (user_id, searched_at desc);

alter table public.profile_search_history enable row level security;

revoke all privileges on table public.profile_search_history from anon, authenticated;
grant select, insert, update, delete on table public.profile_search_history to authenticated;

drop policy if exists "Users can view their own profile search history" on public.profile_search_history;
create policy "Users can view their own profile search history"
on public.profile_search_history for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can save their own profile search history" on public.profile_search_history;
create policy "Users can save their own profile search history"
on public.profile_search_history for insert to authenticated
with check ((select auth.uid()) = user_id and user_id <> searched_profile_id);

drop policy if exists "Users can update their own profile search history" on public.profile_search_history;
create policy "Users can update their own profile search history"
on public.profile_search_history for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id and user_id <> searched_profile_id);

drop policy if exists "Users can delete their own profile search history" on public.profile_search_history;
create policy "Users can delete their own profile search history"
on public.profile_search_history for delete to authenticated
using ((select auth.uid()) = user_id);
