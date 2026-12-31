-- Alumnx Compass: guest-owned history, request deduplication and private resumes.
-- Run once in the Supabase SQL Editor before importing the knowledge index.
begin;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.compass_conversations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists compass_conversations_owner_updated
  on public.compass_conversations(user_id, updated_at desc);

create table if not exists public.compass_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.compass_conversations(id) on delete cascade,
  status text not null check (status in ('running', 'complete', 'error')),
  data jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index if not exists compass_one_running_request
  on public.compass_runs(user_id, conversation_id) where status = 'running';

create table if not exists public.compass_attachments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists compass_attachments_owner_expiry
  on public.compass_attachments(user_id, expires_at);

create table if not exists public.compass_knowledge (
  id text primary key,
  title text not null,
  content text not null,
  source_url text not null,
  embedding extensions.vector(1536),
  search_text tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B')
  ) stored
);
create index if not exists compass_knowledge_text_search
  on public.compass_knowledge using gin(search_text);

alter table public.compass_conversations enable row level security;
alter table public.compass_runs enable row level security;
alter table public.compass_attachments enable row level security;
alter table public.compass_knowledge enable row level security;
revoke all on public.compass_conversations, public.compass_runs,
  public.compass_attachments, public.compass_knowledge from anon, authenticated;
grant select, insert, update, delete on public.compass_conversations,
  public.compass_runs, public.compass_attachments to authenticated;
grant select on public.compass_knowledge to authenticated;
grant all on public.compass_conversations, public.compass_runs,
  public.compass_attachments, public.compass_knowledge to service_role;

drop policy if exists compass_conversations_owner on public.compass_conversations;
create policy compass_conversations_owner on public.compass_conversations
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists compass_runs_owner on public.compass_runs;
create policy compass_runs_owner on public.compass_runs
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists compass_attachments_owner on public.compass_attachments;
create policy compass_attachments_owner on public.compass_attachments
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists compass_knowledge_read on public.compass_knowledge;
create policy compass_knowledge_read on public.compass_knowledge
  for select to authenticated using (true);

create or replace function public.compass_expire_runs()
returns void language sql security invoker set search_path = public as $$
  update public.compass_runs set status = 'error',
    data = data || jsonb_build_object('status', 'error', 'error', 'This request expired. Send the question again.')
  where user_id = (select auth.uid()) and status = 'running' and expires_at < now();
$$;
revoke all on function public.compass_expire_runs() from public, anon, authenticated;
grant execute on function public.compass_expire_runs() to authenticated, service_role;

-- Compatibility helper; current application retrieval uses the hybrid function
-- installed by 202612300002_knowledge_search.sql.
create or replace function public.compass_match_knowledge(
  query_embedding extensions.vector(1536), match_count integer default 5
)
returns table(id text, title text, content text, source_url text, similarity double precision)
language sql stable security invoker set search_path = public, extensions as $$
  select k.id, k.title, k.content, k.source_url,
    (1 - (k.embedding <=> query_embedding))::double precision
  from public.compass_knowledge k where k.embedding is not null
  order by k.embedding <=> query_embedding, k.id
  limit greatest(1, least(coalesce(match_count, 5), 20));
$$;
revoke all on function public.compass_match_knowledge(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.compass_match_knowledge(extensions.vector, integer) to authenticated, service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880,
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists compass_resume_insert on storage.objects;
create policy compass_resume_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists compass_resume_read on storage.objects;
create policy compass_resume_read on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists compass_resume_delete on storage.objects;
create policy compass_resume_delete on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
commit;
