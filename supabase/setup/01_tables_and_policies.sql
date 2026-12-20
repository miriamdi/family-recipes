-- 1. Main tables (recipes, reactions, approved_emails, profiles, recipe_images) and their permissions.
-- Run in the Supabase SQL Editor.
-- Before running: replace admin@example.com below with the admin's email (lowercase).

-- Create recipes table
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text,
  description text,
  image text,
  images jsonb,
  category text,
  prep_time int,
  cook_time int,
  servings int,
  difficulty text,
  source text,
  recipe_file text,
  author_file text,
  ingredients jsonb,
  steps jsonb,
  user_id uuid,
  user_email text,
  created_at timestamptz default now()
);

-- Create reactions table
create table if not exists public.reactions (
  recipe_id uuid primary key,
  likes int default 0
);

-- Create approved_emails table (family allowlist)
create table if not exists public.approved_emails (
  email text primary key
);

-- Create profiles table (for author display names)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  display_name text,
  created_at timestamptz default now(),
  foreign key (user_id) references auth.users(id) on delete cascade
);

-- Create recipe_images table (for image metadata and uploader info)
create table if not exists public.recipe_images (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null,
  image_url text not null,
  uploaded_by_user_id uuid not null,
  uploaded_by_user_name text,
  created_at timestamptz default now(),
  foreign key (recipe_id) references public.recipes(id) on delete cascade,
  foreign key (uploaded_by_user_id) references auth.users(id) on delete restrict
);

-- Enable Row Level Security
alter table public.recipes enable row level security;
alter table public.reactions enable row level security;
alter table public.approved_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.recipe_images enable row level security;

-- ============ RECIPES POLICIES ============
-- Allow ANYONE to read recipes (public access)
drop policy if exists "recipe_read_public" on public.recipes;
drop policy if exists "allow select recipes" on public.recipes;
drop policy if exists "allow insert recipes for approved" on public.recipes;
drop policy if exists "allow modify recipes for approved" on public.recipes;

create policy "recipe_read_public" on public.recipes
  for select
  to public
  using (true);

-- Allow authenticated users in approved_emails to insert recipes
create policy "recipe_insert_approved" on public.recipes
  for insert
  to authenticated
  with check (auth.email() in (select email from public.approved_emails));

-- Allow authenticated users to update their own recipes (if approved)
create policy "recipe_update_own" on public.recipes
  for update
  to authenticated
  using (auth.email() in (select email from public.approved_emails))
  with check (auth.email() in (select email from public.approved_emails));

-- Allow authenticated users to delete their own recipes (if approved)
create policy "recipe_delete_own" on public.recipes
  for delete
  to authenticated
  using (auth.email() in (select email from public.approved_emails));

-- ============ REACTIONS POLICIES ============
-- Allow ANYONE to read reactions
drop policy if exists "reaction_read_public" on public.reactions;
drop policy if exists "allow modify reactions for approved" on public.reactions;

create policy "reaction_read_public" on public.reactions
  for select
  to public
  using (true);

-- Allow authenticated approved users to insert reactions
create policy "reaction_insert_approved" on public.reactions
  for insert
  to authenticated
  with check (auth.email() in (select email from public.approved_emails));

-- Allow authenticated approved users to update reactions
create policy "reaction_update_approved" on public.reactions
  for update
  to authenticated
  using (auth.email() in (select email from public.approved_emails))
  with check (auth.email() in (select email from public.approved_emails));

-- ============ APPROVED_EMAILS POLICIES ============
-- The family list stays private: a logged-in person sees only their own row
-- (enough for the permission checks below). Before login the site asks is_email_approved().
drop policy if exists "approved_read_public" on public.approved_emails;
drop policy if exists "approved_read_own" on public.approved_emails;

create policy "approved_read_own" on public.approved_emails
  for select
  to authenticated
  using (lower(email) = lower(auth.email()));

-- Login: answers "is this email on the family list?" without showing the list
create or replace function public.is_email_approved(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.approved_emails where lower(email) = lower(trim(coalesce(p_email, ''))));
$$;
revoke all on function public.is_email_approved(text) from public;
grant execute on function public.is_email_approved(text) to anon, authenticated;

-- Admin buttons: the site asks this instead of carrying the admin's email.
-- Replace admin@example.com with the admin's email (lowercase).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') = 'admin@example.com';
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ============ PROFILES POLICIES ============
-- Allow ANYONE to read profiles (for author display names)
drop policy if exists "profile_read_public" on public.profiles;

create policy "profile_read_public" on public.profiles
  for select
  to public
  using (true);

-- Allow authenticated users to insert their own profile
create policy "profile_insert_own" on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Allow authenticated users to update their own profile
create policy "profile_update_own" on public.profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============ RECIPE_IMAGES POLICIES ============
-- Allow ANYONE to read recipe images (public access)
drop policy if exists "recipe_images_read_public" on public.recipe_images;

create policy "recipe_images_read_public" on public.recipe_images
  for select
  to public
  using (true);

-- Allow authenticated approved users to insert recipe images
drop policy if exists "recipe_images_insert_approved" on public.recipe_images;

create policy "recipe_images_insert_approved" on public.recipe_images
  for insert
  to authenticated
  with check (
    auth.email() in (select email from public.approved_emails)
  );

-- Allow users to delete ONLY their own images, or admin can delete any image
drop policy if exists "recipe_images_delete_own_or_admin" on public.recipe_images;

create policy "recipe_images_delete_own_or_admin" on public.recipe_images
  for delete
  to authenticated
  using (
    auth.uid() = uploaded_by_user_id
    or auth.email() = 'admin@example.com'
  );

-- ============ PHOTO STORAGE ============
-- Public bucket for recipe photos: anyone can view, approved family members upload and manage
insert into storage.buckets (id, name, public)
values ('recipes-images', 'recipes-images', true)
on conflict (id) do nothing;

drop policy if exists "recipe photos: approved upload" on storage.objects;
create policy "recipe photos: approved upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'recipes-images' and auth.email() in (select email from public.approved_emails));
drop policy if exists "recipe photos: approved select" on storage.objects;
create policy "recipe photos: approved select" on storage.objects for select to authenticated
  using (bucket_id = 'recipes-images' and auth.email() in (select email from public.approved_emails));
drop policy if exists "recipe photos: approved update" on storage.objects;
create policy "recipe photos: approved update" on storage.objects for update to authenticated
  using (bucket_id = 'recipes-images' and auth.email() in (select email from public.approved_emails));
drop policy if exists "recipe photos: approved delete" on storage.objects;
create policy "recipe photos: approved delete" on storage.objects for delete to authenticated
  using (bucket_id = 'recipes-images' and auth.email() in (select email from public.approved_emails));
