import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseKnowledgeChunks, timelineSource } from "../src/lib/knowledge";
import {
  EMBEDDING_MODEL,
  EMBEDDING_TOKEN_LIMIT,
  contentHash,
  embeddingText,
  indexVersion,
  normalizeEmbedding,
  sha256,
  sqlText,
} from "../src/lib/knowledge-index";
import { embedTexts } from "../src/lib/server/embeddings";
import type { Usage } from "../src/lib/types";

// Run from the app directory with --env-file=.env.local --conditions=react-server --import tsx.
type Cached = { vector: number[]; tokenCount: number | null };
const root = process.cwd(),
  cacheDirectory = path.join(root, ".compass", "index");
const cachePath = path.join(cacheDirectory, "knowledge-embeddings.json");
const target = path.join(root, "supabase", "knowledge-index.sql");
const usage: Usage[] = [];
const literal = sqlText;
let phase = "read_source";
async function main() {
  try {
    if (
      process.env.GEMINI_EMBEDDING_MODEL &&
      process.env.GEMINI_EMBEDDING_MODEL !== EMBEDDING_MODEL
    )
      throw new Error(
        "Configured embedding model differs from the pinned index model",
      );
    const text = await readFile(
      path.join(root, "data", "alumnx-knowledge.txt"),
      "utf8",
    );
    const sourceVersion = sha256(text);
    const chunks = [
      ...parseKnowledgeChunks(text).map((chunk) => ({
        ...chunk,
        sourceVersion,
      })),
      {
        ...timelineSource,
        section: timelineSource.title,
        charStart: 0,
        charEnd: timelineSource.text.length,
        sourceVersion: sha256(timelineSource.text),
      },
    ];
    if (
      chunks.length !== 25 ||
      new Set(chunks.map((chunk) => chunk.id)).size !== chunks.length
    )
      throw new Error("Unexpected source snapshot");
    const version = indexVersion(chunks);
    let cache: Record<string, Cached> = {};
    try {
      cache = JSON.parse(await readFile(cachePath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const missing = chunks.filter((chunk) => {
      const item = cache[contentHash(chunk)];
      if (
        !item ||
        (item.tokenCount !== null && (!Number.isInteger(item.tokenCount) ||
          item.tokenCount <= 0 || item.tokenCount > EMBEDDING_TOKEN_LIMIT))
      )
        return true;
      try {
        normalizeEmbedding(item.vector);
        return false;
      } catch {
        return true;
      }
    });
    phase = "generate_document_vectors";
    if (missing.length) {
      console.log(
        JSON.stringify({
          stage: phase,
          documents: chunks.length,
          newEmbeddings: missing.length,
          model: EMBEDDING_MODEL,
        }),
      );
      const result = await embedTexts(
        missing.map(embeddingText),
        "RETRIEVAL_DOCUMENT",
        usage,
      );
      missing.forEach((chunk, index) => {
        cache[contentHash(chunk)] = {
          vector: result.vectors[index],
          tokenCount: result.tokenCounts[index],
        };
      });
      await mkdir(cacheDirectory, { recursive: true });
      await writeFile(cachePath, JSON.stringify(cache), "utf8");
    }
    phase = "prepare_sql";
    const migration = await readFile(
      path.join(
        root,
        "supabase",
        "migrations",
        "202612300002_knowledge_search.sql",
      ),
      "utf8",
    );
    const rows = chunks.map((chunk) => {
      const entry = cache[contentHash(chunk)];
      return (
        "(" +
        [
          literal(chunk.id),
          literal(chunk.title),
          literal(chunk.text),
          literal(chunk.url),
          literal(JSON.stringify(normalizeEmbedding(entry.vector))) +
            "::extensions.vector",
          literal(chunk.section),
          String(chunk.charStart),
          String(chunk.charEnd),
          literal(chunk.sourceVersion),
          literal(contentHash(chunk)),
          literal(version),
          literal(EMBEDDING_MODEL),
          String(entry.tokenCount),
          "now()",
        ].join(", ") +
        ")"
      );
    });
    const columns =
      "id, title, content, source_url, embedding, section_title, char_start, char_end, source_sha256, content_hash, index_version, embedding_model, embedding_input_tokens, indexed_at";
    const updates = columns
      .split(", ")
      .filter((column) => column !== "id")
      .map((column) => `${column} = excluded.${column}`)
      .join(",\n  ");
    const sql =
      "-- Alumnx Compass knowledge index: 24 KB chunks + 1 official brief summary.\n" +
      "-- Contains only the supplied KB text and vectors; no credentials or resume data.\n" +
      "-- Run this entire file in the Supabase SQL Editor. It is safe to run again.\n" +
      `-- Model: ${EMBEDDING_MODEL}; dimensions: 1536; index version: ${version}.\n\n` +
      migration.replace(/commit;\s*$/i, "") +
      `\ninsert into public.compass_knowledge (${columns}) values\n${rows.join(",\n")}\non conflict (id) do update set\n  ${updates};\ncommit;\n\n` +
      `select count(*) as indexed_chunks from public.compass_knowledge where index_version = ${literal(version)} and embedding is not null;\n`;
    await writeFile(target, sql, "utf8");
    const documentTokens = chunks.map((chunk) => cache[contentHash(chunk)].tokenCount);
    const allTokenCountsKnown = documentTokens.every((count) => count !== null);
    const report = {
      generatedAt: new Date().toISOString(),
      chunks: chunks.length,
      newEmbeddings: missing.length,
      reusedEmbeddings: chunks.length - missing.length,
      model: EMBEDDING_MODEL,
      dimensions: 1536,
      version,
      maximumDocumentTokens: allTokenCountsKnown ? Math.max(...documentTokens.map((count) => count!)) : null,
      totalDocumentTokens: allTokenCountsKnown ? documentTokens.reduce<number>((sum, count) => sum + count!, 0) : null,
      estimatedNewEmbeddingCostUsd: usage.length
        ? usage.every((row) => row.cost !== null)
          ? usage.reduce((total, row) => total + row.cost!, 0)
          : null
        : 0,
      inputCountSource: usage.length ? usage[0]?.inputSource ?? "unreported" : "cached",
      sqlFile: target,
      sqlBytes: Buffer.byteLength(sql),
      cloudInstalled: false,
    };
    if (process.env.COMPASS_INDEX_REPORT)
      await writeFile(
        process.env.COMPASS_INDEX_REPORT,
        JSON.stringify(report, null, 2),
      );
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    // Provider errors may include keys or request URLs. Print only the failing operation.
    console.error(
      JSON.stringify({
        prepared: false,
        failedStep: phase,
        reason:
          error instanceof Error && /^[A-Za-z0-9_]{1,64}$/.test(error.message)
            ? error.message
            : "IndexBuildError",
      }),
    );
    process.exitCode = 1;
  }
}
void main();
