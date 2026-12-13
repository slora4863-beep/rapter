create table public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 60),
  slug text not null unique,
  description text not null default '' check (char_length(description) <= 500),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

alter table public.posts
  add column community_id uuid references public.communities(id) on delete set null;

create index communities_created_at_idx on public.communities (created_at desc);
create index community_members_user_id_idx on public.community_members (user_id);
create index posts_community_created_at_idx on public.posts (community_id, created_at desc);

alter table public.communities enable row level security;
alter table public.community_members enable row level security;

grant select, insert, update, delete on public.communities to authenticated;
grant select, insert, delete on public.community_members to authenticated;
grant select, insert, update, delete on public.posts to authenticated;

create policy "Authenticated users can view communities"
on public.communities for select to authenticated
using (true);

create policy "Users can create communities"
on public.communities for insert to authenticated
with check ((select auth.uid()) = created_by);

create policy "Community creators can update their communities"
on public.communities for update to authenticated
using ((select auth.uid()) = created_by)
with check ((select auth.uid()) = created_by);

create policy "Community creators can delete their communities"
on public.communities for delete to authenticated
using ((select auth.uid()) = created_by);

create policy "Authenticated users can view community memberships"
on public.community_members for select to authenticated
using (true);

create policy "Users can join communities"
on public.community_members for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (
    role = 'member'
    or exists (
      select 1 from public.communities c
      where c.id = community_id and c.created_by = (select auth.uid())
    )
  )
);

create policy "Users can leave communities"
on public.community_members for delete to authenticated
using (
  (select auth.uid()) = user_id
  and role = 'member'
);

drop policy if exists "Users can create their own posts" on public.posts;
create policy "Users can create their own posts"
on public.posts for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (
    community_id is null
    or exists (
      select 1 from public.community_members cm
      where cm.community_id = posts.community_id
        and cm.user_id = (select auth.uid())
    )
  )
);

drop policy if exists "Users can update their own posts" on public.posts;
create policy "Users can update their own posts"
on public.posts for update to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and (
    community_id is null
    or exists (
      select 1 from public.community_members cm
      where cm.community_id = posts.community_id
        and cm.user_id = (select auth.uid())
    )
  )
);