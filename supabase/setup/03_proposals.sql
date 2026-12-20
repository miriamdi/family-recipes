-- 3. Proposals page (ideas and comments).

-- Proposals table
create table if not exists proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  content text not null,
  created_at timestamp with time zone default timezone('utc', now())
);

-- Important marks table
create table if not exists important_marks (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid references proposals(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamp with time zone default timezone('utc', now()),
  unique (proposal_id, user_id)
);

-- Comments on proposals
create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references proposals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  created_at timestamp with time zone default now()
);

alter table proposals enable row level security;
alter table important_marks enable row level security;
alter table comments enable row level security;

-- Everyone can read; logged-in family members write, and change or delete only their own
drop policy if exists "proposals_read" on proposals;
create policy "proposals_read" on proposals for select using (true);
drop policy if exists "proposals_insert_own" on proposals;
create policy "proposals_insert_own" on proposals for insert to authenticated
  with check (auth.uid() = user_id and auth.email() in (select email from public.approved_emails));
drop policy if exists "proposals_update_own" on proposals;
create policy "proposals_update_own" on proposals for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "proposals_delete_own" on proposals;
create policy "proposals_delete_own" on proposals for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "marks_read" on important_marks;
create policy "marks_read" on important_marks for select using (true);
drop policy if exists "marks_insert_own" on important_marks;
create policy "marks_insert_own" on important_marks for insert to authenticated
  with check (auth.uid() = user_id and auth.email() in (select email from public.approved_emails));
drop policy if exists "marks_delete_own" on important_marks;
create policy "marks_delete_own" on important_marks for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "comments_read" on comments;
create policy "comments_read" on comments for select using (true);
drop policy if exists "comments_insert_own" on comments;
create policy "comments_insert_own" on comments for insert to authenticated
  with check (auth.uid() = user_id and auth.email() in (select email from public.approved_emails));
drop policy if exists "comments_delete_own" on comments;
create policy "comments_delete_own" on comments for delete to authenticated
  using (auth.uid() = user_id);
