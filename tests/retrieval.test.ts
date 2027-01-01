import { vi, it, expect, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Source } from "../src/lib/types";
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/embeddings", () => ({ embedTexts: vi.fn() }));
import { embedTexts } from "../src/lib/server/embeddings";
import { retrieveKnowledge } from "../src/lib/server/retrieval";
import { contentHash } from "../src/lib/knowledge-index";
import { timelineSource } from "../src/lib/knowledge";
const sources: Source[] = [
  {
    id: "fees",
    title: "Program fees",
    text: "The accelerator program fee is inclusive of GST.",
    url: "https://example.com/fees",
  },
  {
    id: "support",
    title: "Placement support fees",
    text: "The placement support program has an additional fee.",
    url: "https://example.com/support",
  },
  {
    id: "event",
    title: "6. FDE Talent Hunt",
    text: "The older challenge result date is 6 January.",
    url: "https://example.com/event",
  },
  timelineSource,
];
function database(
  options: {
    ready?: boolean;
    stale?: boolean;
    rows?: unknown[];
    error?: boolean;
  } = {},
) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    not: vi.fn(() => query),
    abortSignal: vi.fn(async () => ({
      data:
        options.ready === false
          ? []
          : sources.map((source) => ({
              id: source.id,
              content_hash: options.stale ? "old" : contentHash(source),
            })),
      error: null,
    })),
  };
  const rpc = vi.fn(() => ({
    abortSignal: vi.fn(async () => ({
      data:
        options.rows ??
        sources
          .slice(0, 2)
          .map((source) => ({
            id: source.id,
            title: source.title,
            content: source.text,
            source_url: source.url,
          })),
      error: options.error ? { code: "PGRST202" } : null,
    })),
  }));
  return { from: vi.fn(() => query), rpc } as unknown as SupabaseClient;
}
beforeEach(() => {
  vi.mocked(embedTexts).mockReset();
  vi.mocked(embedTexts).mockResolvedValue({
    vectors: [Array(1536).fill(0.01)],
    tokenCounts: [10],
  });
});
it("uses all program evidence for a personalised choice rather than retrieving only one plan", async () => {
  const result = await retrieveKnowledge("Which Alumnx program best fits my saved career profile?", sources, "", database(), []);
  expect(result.method).toBe("full-document");
  expect(result.sources).toEqual(sources);
  expect(embedTexts).not.toHaveBeenCalled();
});
it("does not spend embedding tokens until the current index is installed", async () => {
  const result = await retrieveKnowledge(
    "program fees",
    sources,
    "",
    database({ ready: false }),
    [],
  );
  expect(result.method).toBe("keyword");
  expect(result.sources.map((source) => source.id)).toContain("fees");
  expect(embedTexts).not.toHaveBeenCalled();
});
it("uses hybrid results only when they match the current canonical sources", async () => {
  const result = await retrieveKnowledge(
    "program fees",
    sources,
    "",
    database(),
    [],
  );
  expect(result.method).toBe("hybrid");
  expect(result.sources.map((source) => source.id)).toEqual([
    "fees",
    "support",
  ]);
  expect(embedTexts).toHaveBeenCalledOnce();
});
it("rejects stale indexes without sending a query to the embedding model", async () => {
  expect(
    (
      await retrieveKnowledge(
        "program fees",
        sources,
        "",
        database({ stale: true }),
        [],
      )
    ).method,
  ).toBe("keyword");
  expect(embedTexts).not.toHaveBeenCalled();
});
it("keeps grounded chat available if embeddings or the database search fail", async () => {
  vi.mocked(embedTexts).mockRejectedValueOnce(
    new Error("Provider unavailable"),
  );
  expect(
    (await retrieveKnowledge("program fees", sources, "", database(), []))
      .method,
  ).toBe("keyword");
  expect(
    (
      await retrieveKnowledge(
        "program fees",
        sources,
        "",
        database({ error: true }),
        [],
      )
    ).method,
  ).toBe("keyword");
});
it("never turns a stale passage or unknown ID into citation evidence", async () => {
  const result = await retrieveKnowledge(
    "program fees",
    sources,
    "",
    database({
      rows: [
        {
          id: "fees",
          title: "Program fees",
          content: "Invented price",
          source_url: sources[0].url,
        },
      ],
    }),
    [],
  );
  expect(result.method).toBe("keyword");
  expect(
    result.sources.every((source) => !source.text.includes("Invented")),
  ).toBe(true);
});
it("uses the full document for broad comparisons without an embedding call", async () => {
  const db = database();
  expect(
    (await retrieveKnowledge("Compare all programs", sources, "", db, []))
      .method,
  ).toBe("full-document");
  expect(embedTexts).not.toHaveBeenCalled();
  expect(db.from).not.toHaveBeenCalled();
});
it("supplies both conflicting event sources while keeping at most five chunks", async () => {
  const rows = [sources[0], sources[2]].map((source) => ({
    id: source.id,
    title: source.title,
    content: source.text,
    source_url: source.url,
  }));
  const result = await retrieveKnowledge(
    "Talent Hunt result date",
    sources,
    "",
    database({ rows }),
    [],
  );
  expect(result.method).toBe("hybrid");
  expect(result.sources.map((source) => source.id)).toContain("BRIEF-TIMELINE");
  expect(result.sources.length).toBeLessThanOrEqual(5);
});
