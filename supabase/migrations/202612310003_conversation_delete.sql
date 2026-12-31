-- Allow a signed-in workspace owner to delete their own conversations.
-- Keep the existing owner policy and row-level security unchanged.
begin;
do $$
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'compass_conversations' and c.relrowsecurity
  ) then
    raise exception 'Conversation row-level security must be enabled before granting deletion';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'compass_conversations'
      and policyname = 'compass_conversations_owner' and cmd = 'ALL'
      and 'authenticated' = any(roles)
      and qual like '%auth.uid()%' and qual like '%user_id%'
  ) then
    raise exception 'The existing workspace-owner policy must be present before granting deletion';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'compass_conversations'
      and cmd in ('ALL', 'DELETE') and roles && array['authenticated', 'public']::name[]
      and policyname <> 'compass_conversations_owner'
  ) then
    raise exception 'Review additional conversation deletion policies before applying this migration';
  end if;
end;
$$;
grant delete on public.compass_conversations to authenticated;
commit;
