-- BBTodo: simple public database schema
-- No users or permissions. Anyone with your Supabase public key can read and
-- change the data. A shared page should query only the supplied share_code.

create extension if not exists pgcrypto;

create table public.todo_lists (
  id uuid primary key default gen_random_uuid(),
  share_code uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.todo_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.todo_lists(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 500),
  is_completed boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- Keeps list and item ordering queries fast.
create index todo_lists_position_idx
  on public.todo_lists(position);

create index todo_items_list_position_idx
  on public.todo_items(list_id, position);

-- This project intentionally has no access control.
alter table public.todo_lists disable row level security;
alter table public.todo_items disable row level security;

grant select, insert, update, delete
  on public.todo_lists to anon, authenticated;

grant select, insert, update, delete
  on public.todo_items to anon, authenticated;

-- Optional starter data. Delete this section if you want an empty database.
with new_lists as (
  insert into public.todo_lists (name, position)
  values
    ('Today', 0),
    ('Work', 1),
    ('Home', 2)
  returning id, name
)
insert into public.todo_items (list_id, title, is_completed, position)
select id, 'Reply to project emails', true, 0 from new_lists where name = 'Today'
union all
select id, 'Review the launch checklist', false, 1 from new_lists where name = 'Today'
union all
select id, 'Pick up groceries', false, 2 from new_lists where name = 'Today'
union all
select id, 'Prepare notes for Monday', false, 0 from new_lists where name = 'Work'
union all
select id, 'Send weekly update', false, 1 from new_lists where name = 'Work'
union all
select id, 'Book a dentist appointment', false, 0 from new_lists where name = 'Home';

