import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Usage } from "../src/lib/types";

const provider = vi.hoisted(() => ({ countTokens: vi.fn(), embedContent: vi.fn(), constructorOptions: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@google/genai", () => ({ GoogleGenAI: class {
  models = provider;
  constructor(options: unknown) { provider.constructorOptions(options); }
} }));
vi.mock("../src/lib/server/store", () => ({ AppError: class extends Error { constructor(message: string, public status = 400) { super(message); } } }));
import { embedTexts } from "../src/lib/server/embeddings";
import { assertGeminiRequestSize } from "../src/lib/server/gemini-client";

const vector = () => [1, ...Array(1535).fill(0)];
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("GEMINI_FDE_TALENT_HUNT_KEY", "synthetic-credit-key");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-direct-key");
  vi.stubEnv("GEMINI_BASE_URL", "https://fde-talent-hunt-geminikeys.onrender.com");
  vi.stubEnv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001");
  provider.embedContent.mockResolvedValue({ embeddings: [{ values: vector() }] });
});
afterEach(() => vi.unstubAllEnvs());
it("embeds through the credit service without calling its unsupported token counter", async () => {
  const usage: Usage[] = [];
  const result = await embedTexts(["Synthetic program question"], "RETRIEVAL_QUERY", usage);
  expect(provider.constructorOptions).toHaveBeenCalledWith({ apiKey: "synthetic-credit-key", httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" } });
  expect(provider.countTokens).not.toHaveBeenCalled();
  expect(result.vectors[0]).toHaveLength(1536);
  expect(result.tokenCounts).toEqual([null]);
  expect(usage[0]).toMatchObject({ status: "success", input: null, output: 0, cost: null });
  expect(usage[0].inputSource).toBeUndefined();
});
it("uses actual provider totals when they are reported", async () => {
  provider.embedContent.mockResolvedValue({ embeddings: [{ values: vector() }], usageMetadata: { promptTokenCount: 41 } });
  const usage: Usage[] = [];
  await embedTexts(["Synthetic program question"], "RETRIEVAL_QUERY", usage);
  expect(usage[0]).toMatchObject({ input: 41, inputSource: "provider", status: "success" });
  expect(usage[0].cost).toBeGreaterThan(0);
});
it("uses per-embedding statistics when no aggregate total is present", async () => {
  provider.embedContent.mockResolvedValue({ embeddings: [{ values: vector(), statistics: { tokenCount: 15 } }] });
  const usage: Usage[] = [];
  const result = await embedTexts(["Synthetic program question"], "RETRIEVAL_QUERY", usage);
  expect(result.tokenCounts).toEqual([15]);
  expect(usage[0]).toMatchObject({ input: 15, inputSource: "provider" });
});
it("retains unavailable usage when an issued embedding request fails", async () => {
  provider.embedContent.mockRejectedValue({ status: 503 });
  const usage: Usage[] = [];
  await expect(embedTexts(["Synthetic program question"], "RETRIEVAL_QUERY", usage)).rejects.toMatchObject({ status: 503 });
  expect(usage[0]).toMatchObject({ status: "error", input: null, output: 0, cost: null });
});
it("preserves the existing exact-token preflight for a direct connection", async () => {
  vi.stubEnv("GEMINI_FDE_TALENT_HUNT_KEY", "");
  vi.stubEnv("GEMINI_BASE_URL", "");
  provider.countTokens.mockResolvedValue({ totalTokens: 12 });
  const usage: Usage[] = [];
  await embedTexts(["Synthetic program question"], "RETRIEVAL_QUERY", usage);
  expect(provider.countTokens).toHaveBeenCalledOnce();
  expect(usage[0]).toMatchObject({ input: 12, inputSource: "countTokens", status: "success" });
});
it("rejects oversized UTF-8 credit requests before dispatch", () => {
  expect(() => assertGeminiRequestSize({ text: "😀".repeat(50000) })).toThrow();
});
it("allows normal credit requests", () => {
  expect(() => assertGeminiRequestSize({ text: "A short synthetic question" })).not.toThrow();
});
it("keeps the credit service's size limit scoped to credit requests", () => {
  vi.stubEnv("GEMINI_FDE_TALENT_HUNT_KEY", "");
  vi.stubEnv("GEMINI_BASE_URL", "");
  expect(() => assertGeminiRequestSize({ text: "a".repeat(200000) })).not.toThrow();
});
