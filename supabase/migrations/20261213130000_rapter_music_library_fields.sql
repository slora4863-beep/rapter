-- Extend the existing RAPTER music_tracks table for the Music Library UI.
-- Tracks are visible only after the library manager confirms rights and publishes them.

alter table public.music_tracks
  add column if not exists genre text,
  add column if not exists license_name text,
  add column if not exists license_url text;

alter table public.music_tracks enable row level security;

revoke all privileges on public.music_tracks from anon, authenticated;
grant select on public.music_tracks to authenticated;

drop policy if exists "Published RAPTER tracks are viewable by authenticated users" on public.music_tracks;
drop policy if exists "Authenticated users can view approved RAPTER tracks" on public.music_tracks;
create policy "Authenticated users can view approved RAPTER tracks"
on public.music_tracks
for select
to authenticated
using (is_published = true and rights_confirmed = true);

create index if not exists music_tracks_published_title_idx
on public.music_tracks (title)
where is_published = true and rights_confirmed = true;
