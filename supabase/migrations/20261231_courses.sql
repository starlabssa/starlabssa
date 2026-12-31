-- STAR Labs course hub. Adds tables only; nothing existing is changed or removed. Safe to run more than once.
-- Run in Supabase: SQL Editor → New query → paste → Run.

create table if not exists public.courses (
  id            uuid primary key default gen_random_uuid(),
  clerk_user_id text not null,
  major         text not null,
  title         text not null,
  background    text not null default '',
  exam_date     date,
  created_at    timestamptz not null default now()
);
create index if not exists idx_courses_user on public.courses (clerk_user_id, created_at desc);

-- Text of what the student uploaded. The files themselves are never stored.
create table if not exists public.course_materials (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses(id) on delete cascade,
  kind       text not null check (kind in ('syllabus', 'notes', 'exam')),
  name       text not null,
  content    text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_materials_course on public.course_materials (course_id);

create table if not exists public.chapters (
  id             uuid primary key default gen_random_uuid(),
  course_id      uuid not null references public.courses(id) on delete cascade,
  kind           text not null check (kind in ('refresher', 'chapter', 'diagnostic', 'past_exam', 'workshop')),
  position       integer not null,
  title          text not null,
  summary        text not null default '',
  topics         text[] not null default '{}',
  sources        text[] not null default '{}',
  likely_on_exam boolean not null default false,
  status         text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  created_at     timestamptz not null default now()
);
create index if not exists idx_chapters_course on public.chapters (course_id, position);

-- A chapter's chat. Deleting a course deletes its chapter chats too.
alter table public.conversations add column if not exists chapter_id uuid references public.chapters(id) on delete cascade;
create index if not exists idx_conversations_chapter on public.conversations (chapter_id);

-- Same rule as every other table: only the server reads and writes.
alter table public.courses          enable row level security;
alter table public.course_materials enable row level security;
alter table public.chapters         enable row level security;
revoke all on public.courses, public.course_materials, public.chapters from anon, authenticated;
grant select, insert, update, delete on public.courses, public.course_materials, public.chapters to service_role;
