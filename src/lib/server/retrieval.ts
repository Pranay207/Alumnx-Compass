import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Source, Usage } from "../types";
import { retrieve, words } from "../domain";
import { EMBEDDING_MODEL, contentHash, indexVersion } from "../knowledge-index";
import { embedTexts } from "./embeddings";

export type RetrievalResult = {
  sources: Source[];
  method: "hybrid" | "keyword" | "full-document";
  fallback?: string;
};
export async function indexReady(db: SupabaseClient, sources: Source[]) {
  const version = indexVersion(sources);
  const { data, error } = await db
    .from("compass_knowledge")
    .select("id,content_hash")
    .eq("index_version", version)
    .eq("embedding_model", EMBEDDING_MODEL)
    .not("embedding", "is", null)
    .abortSignal(AbortSignal.timeout(8000));
  if (error || !data || data.length !== sources.length) return false;
  const hashes = new Map(data.map((row) => [row.id, row.content_hash]));
  return sources.every(
    (source) => hashes.get(source.id) === contentHash(source),
  );
}
function withTimeline(selected: Source[], sources: Source[]) {
  const correction = sources.find((source) => source.id === "BRIEF-TIMELINE");
  if (
    !correction ||
    !selected.some((source) => source.title.startsWith("6. FDE Talent Hunt")) ||
    selected.some((source) => source.id === correction.id)
  )
    return selected;
  return [...selected.slice(0, 4), correction];
}
export async function retrieveKnowledge(
  query: string,
  sources: Source[],
  history: string,
  db: SupabaseClient | null,
  usage: Usage[],
): Promise<RetrievalResult> {
  if (/compare|all programs|everything|overview/i.test(query) ||
    (/\b(?:programs?|accelerator|mentorship)\b/i.test(query) && /\b(?:choose|best|fits?|recommend|suited)\b/i.test(query)))
    return { sources, method: "full-document" };
  let fallback = db ? "index_not_ready" : "local_search";
  if (db) {
    try {
      if (await indexReady(db, sources)) {
        fallback = "embedding_unavailable";
        const input =
          history && history !== query
            ? `${query}\n\nRecent conversation context: ${history.slice(-1000)}`
            : query;
        const { vectors } = await embedTexts([input], "RETRIEVAL_QUERY", usage);
        fallback = "search_unavailable";
        const keywordQuery = [
          ...new Set(words(query + " " + history.slice(-500))),
        ]
          .slice(0, 40)
          .join(" OR ");
        const { data, error } = await db
          .rpc("compass_hybrid_knowledge", {
            query_text: keywordQuery,
            query_embedding: vectors[0],
            expected_version: indexVersion(sources),
            match_count: 5,
          })
          .abortSignal(AbortSignal.timeout(8000));
        if (!error && Array.isArray(data)) {
          const known = new Map(sources.map((source) => [source.id, source]));
          const selected: Source[] = [];
          for (const row of data) {
            const source = known.get(row.id);
            // Only exact, current source passages can become citation evidence.
            if (
              !source ||
              source.text !== row.content ||
              source.url !== row.source_url ||
              source.title !== row.title
            )
              throw new Error("StaleKnowledgeIndex");
            if (!selected.some((item) => item.id === source.id))
              selected.push(source);
          }
          if (selected.length >= 2)
            return {
              sources: withTimeline(selected.slice(0, 5), sources),
              method: "hybrid",
            };
          return {
            sources,
            method: "full-document",
            fallback: "insufficient_retrieval",
          };
        }
      }
    } catch {
      /* Keep chat working with canonical keyword evidence; never expose provider errors. */
    }
  }
  const selected = withTimeline(retrieve(query, sources, history), sources);
  return selected.length >= 2
    ? { sources: selected, method: "keyword", fallback }
    : { sources, method: "full-document", fallback };
}
