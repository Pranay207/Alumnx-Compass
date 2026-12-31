-- Add the knowledge index metadata and read-only hybrid retrieval.
-- The generated knowledge-index.sql includes this migration and the 25 source vectors.
begin;
alter table public.compass_knowledge
  add column if not exists section_title text,
  add column if not exists char_start integer,
  add column if not exists char_end integer,
  add column if not exists source_sha256 text,
  add column if not exists content_hash text,
  add column if not exists index_version text,
  add column if not exists embedding_model text,
  add column if not exists embedding_input_tokens integer,
  add column if not exists indexed_at timestamptz;

create or replace function public.compass_hybrid_knowledge(
  query_text text,
  query_embedding extensions.vector(1536),
  expected_version text,
  match_count integer default 5
)
returns table(id text, title text, content text, source_url text, similarity double precision, score double precision)
language sql stable security invoker set search_path = public, extensions as $$
  with corpus as (
    select k.* from public.compass_knowledge k
    where k.index_version = expected_version and k.embedding_model = 'gemini-embedding-001'
      and k.embedding is not null
  ), lexical as (
    select c.id, row_number() over (
      order by ts_rank_cd(c.search_text, websearch_to_tsquery('english', left(query_text, 6000))) desc, c.id
    ) as rank
    from corpus c
    where c.search_text @@ websearch_to_tsquery('english', left(query_text, 6000))
    order by ts_rank_cd(c.search_text, websearch_to_tsquery('english', left(query_text, 6000))) desc, c.id
    limit 20
  ), semantic as (
    select c.id, 1 - (c.embedding <=> query_embedding) as similarity,
      row_number() over (order by c.embedding <=> query_embedding, c.id) as rank
    from corpus c
    where 1 - (c.embedding <=> query_embedding) >= 0.35
    order by c.embedding <=> query_embedding, c.id
    limit 20
  ), fused as (
    select coalesce(l.id, s.id) as id, s.similarity,
      coalesce(1.0 / (60 + l.rank), 0) + coalesce(1.0 / (60 + s.rank), 0) as score
    from lexical l full outer join semantic s on l.id = s.id
  )
  select c.id, c.title, c.content, c.source_url, f.similarity, f.score::double precision
  from fused f join corpus c on c.id = f.id
  order by f.score desc, c.id
  limit greatest(1, least(coalesce(match_count, 5), 5))
$$;

revoke all on function public.compass_hybrid_knowledge(text, extensions.vector, text, integer) from public, anon, authenticated;
grant execute on function public.compass_hybrid_knowledge(text, extensions.vector, text, integer) to authenticated, service_role;
-- Clients can read the supplied KB, but cannot insert, change or delete its index.
revoke insert, update, delete on public.compass_knowledge from anon, authenticated;
grant select on public.compass_knowledge to authenticated;
commit;
