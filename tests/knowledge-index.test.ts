import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  parseKnowledge,
  parseKnowledgeChunks,
  timelineSource,
  KNOWLEDGE_SOURCE_URL,
} from "../src/lib/knowledge";
import {
  contentHash,
  indexVersion,
  normalizeEmbedding,
  sqlText,
  sha256,
} from "../src/lib/knowledge-index";
const text = readFileSync(
  new URL("../data/alumnx-knowledge.txt", import.meta.url),
  "utf8",
);
const chunks = parseKnowledgeChunks(text);
it("preserves the documented chunk boundaries and current source text", () => {
  expect(chunks).toHaveLength(24);
  expect(chunks.filter((chunk) => chunk.id.startsWith("KB-4-"))).toMatchObject([
    { id: "KB-4-1", charStart: 0, charEnd: 3799 },
    { id: "KB-4-2", charStart: 3550, charEnd: 5330 },
  ]);
  expect(
    chunks.map(({ id, title, text, url }) => ({ id, title, text, url })),
  ).toEqual(parseKnowledge(text));
  expect(
    chunks.every(
      (chunk) => chunk.text.length === chunk.charEnd - chunk.charStart,
    ),
  ).toBe(true);
});
it("uses the current official source snapshot and corrected event facts", () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL("../data/knowledge-source.json", import.meta.url),
      "utf8",
    ),
  );
  expect(manifest.sourceUrl).toBe(KNOWLEDGE_SOURCE_URL);
  expect(sha256(text)).toBe(manifest.sha256);
  expect(chunks.every((chunk) => chunk.url === KNOWLEDGE_SOURCE_URL)).toBe(
    true,
  );
  const event = chunks.find((chunk) => chunk.title === "6. FDE Talent Hunt");
  expect(event?.text).toContain("Open to graduates of 2026 or earlier");
  expect(event?.text).toContain("29 Dec 2026");
  expect(event?.text).toContain("7 January");
  expect(event?.text).not.toContain("28 Dec 2026");
  expect(event?.text).not.toContain("6 January");
  expect(timelineSource.text).toContain("graduates of 2026 or earlier");
  expect(timelineSource.text).not.toContain("conflict");
});
it("includes both content and provenance in the index version", () => {
  const all = [...chunks, timelineSource],
    version = indexVersion(all);
  expect(indexVersion([...all].reverse())).toBe(version);
  expect(
    contentHash({ ...chunks[0], text: chunks[0].text + " changed" }),
  ).not.toBe(contentHash(chunks[0]));
  expect(
    indexVersion(
      all.map((source) =>
        source.id === timelineSource.id
          ? { ...source, url: source.url + "#updated" }
          : source,
      ),
    ),
  ).not.toBe(version);
});
it("normalizes the requested dimensions and rejects invalid vectors", () => {
  const normalized = normalizeEmbedding(Array(1536).fill(2));
  expect(Math.hypot(...normalized)).toBeCloseTo(1, 10);
  expect(() => normalizeEmbedding([1, 2])).toThrow();
  expect(() => normalizeEmbedding(Array(1536).fill(0))).toThrow();
  expect(() => normalizeEmbedding(Array(1536).fill(NaN))).toThrow();
});
it("escapes quotes and line endings without changing source bytes on SQL-editor paste", () => {
  expect(sqlText("O'Brien\\demo\r\nsecond\tline")).toBe(
    "E'O''Brien\\\\demo\\r\\nsecond\\tline'",
  );
});
