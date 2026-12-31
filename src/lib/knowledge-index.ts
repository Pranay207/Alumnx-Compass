import { createHash } from "node:crypto";
import type { Source } from "./types";
export const EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 1536;
export const EMBEDDING_TOKEN_LIMIT = 2048;
export const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export function embeddingText(source: Source) {
  return `${source.title}\n\n${source.text}`;
}
export function contentHash(source: Source) {
  return sha256(
    JSON.stringify([
      EMBEDDING_MODEL,
      EMBEDDING_DIMENSIONS,
      source.id,
      source.title,
      source.text,
      source.url,
    ]),
  );
}
export function indexVersion(sources: Source[]) {
  return sha256(
    JSON.stringify(
      sources
        .map((source) => [source.id, contentHash(source)])
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    ),
  );
}
// Preserve CRLF and tabs through editor/clipboard newline normalization.
export function sqlText(text: string) {
  return (
    "E'" +
    text
      .replaceAll("\\", "\\\\")
      .replaceAll("'", "''")
      .replaceAll("\r", "\\r")
      .replaceAll("\n", "\\n")
      .replaceAll("\t", "\\t") +
    "'"
  );
}
export function normalizeEmbedding(values: number[] | undefined): number[] {
  if (
    !values ||
    values.length !== EMBEDDING_DIMENSIONS ||
    values.some((value) => !Number.isFinite(value))
  )
    throw new Error("InvalidEmbedding");
  const norm = Math.hypot(...values);
  if (norm === 0 || !Number.isFinite(norm))
    throw new Error("InvalidEmbeddingNorm");
  return values.map((value) => value / norm);
}
