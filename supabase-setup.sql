-- Deluxe Watch Admin access setup
-- Run this in Supabase SQL Editor for project eixwaavbpuqllhenoagz.
-- First create/sign up the admin account using Supabase Authentication.
-- Then replace the UUID below with that account's auth.users.id and run the INSERT.

create table if not exists public.dw_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.dw_admins enable row level security;

create or replace function public.dw_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.dw_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.dw_is_admin() from public;
grant execute on function public.dw_is_admin() to authenticated;

drop policy if exists "Admins can read own admin record" on public.dw_admins;
create policy "Admins can read own admin record"
on public.dw_admins for select to authenticated
using (user_id = (select auth.uid()));

-- Catalogue is readable by the Deluxe Watch app.
alter table public.dw_movies enable row level security;
alter table public.dw_shows enable row level security;
alter table public.dw_seasons enable row level security;
alter table public.dw_episodes enable row level security;

drop policy if exists "Public can read movies" on public.dw_movies;
create policy "Public can read movies" on public.dw_movies
for select to anon, authenticated using (true);
drop policy if exists "Admins manage movies" on public.dw_movies;
create policy "Admins manage movies" on public.dw_movies
for all to authenticated using (public.dw_is_admin()) with check (public.dw_is_admin());

drop policy if exists "Public can read shows" on public.dw_shows;
create policy "Public can read shows" on public.dw_shows
for select to anon, authenticated using (true);
drop policy if exists "Admins manage shows" on public.dw_shows;
create policy "Admins manage shows" on public.dw_shows
for all to authenticated using (public.dw_is_admin()) with check (public.dw_is_admin());

drop policy if exists "Public can read seasons" on public.dw_seasons;
create policy "Public can read seasons" on public.dw_seasons
for select to anon, authenticated using (true);
drop policy if exists "Admins manage seasons" on public.dw_seasons;
create policy "Admins manage seasons" on public.dw_seasons
for all to authenticated using (public.dw_is_admin()) with check (public.dw_is_admin());

drop policy if exists "Public can read episodes" on public.dw_episodes;
create policy "Public can read episodes" on public.dw_episodes
for select to anon, authenticated using (true);
drop policy if exists "Admins manage episodes" on public.dw_episodes;
create policy "Admins manage episodes" on public.dw_episodes
for all to authenticated using (public.dw_is_admin()) with check (public.dw_is_admin());

-- Ensure the public media bucket exists. Check the bucket's file size limit in
-- Storage settings before attempting large video uploads.
insert into storage.buckets (id, name, public)
values ('deluxe-watch-media', 'deluxe-watch-media', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view Deluxe Watch media" on storage.objects;
create policy "Public can view Deluxe Watch media"
on storage.objects for select to anon, authenticated
using (bucket_id = 'deluxe-watch-media');

drop policy if exists "Admins upload Deluxe Watch media" on storage.objects;
create policy "Admins upload Deluxe Watch media"
on storage.objects for insert to authenticated
with check (bucket_id = 'deluxe-watch-media' and public.dw_is_admin());

drop policy if exists "Admins update Deluxe Watch media" on storage.objects;
create policy "Admins update Deluxe Watch media"
on storage.objects for update to authenticated
using (bucket_id = 'deluxe-watch-media' and public.dw_is_admin())
with check (bucket_id = 'deluxe-watch-media' and public.dw_is_admin());

drop policy if exists "Admins delete Deluxe Watch media" on storage.objects;
create policy "Admins delete Deluxe Watch media"
on storage.objects for delete to authenticated
using (bucket_id = 'deluxe-watch-media' and public.dw_is_admin());

-- After creating your admin account, run this separately:
-- insert into public.dw_admins (user_id)
-- values ('REPLACE-WITH-AUTH-USER-UUID');


-- API grants required for the browser client; RLS still controls which rows/actions are allowed.
grant select on public.dw_movies, public.dw_shows, public.dw_seasons, public.dw_episodes to anon, authenticated;
grant insert, update, delete on public.dw_movies, public.dw_shows, public.dw_seasons, public.dw_episodes to authenticated;
grant select on public.dw_admins to authenticated;
grant usage on schema public to anon, authenticated;
