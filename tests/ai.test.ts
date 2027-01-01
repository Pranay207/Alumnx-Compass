import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Usage } from "../src/lib/types";

const provider = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@google/genai", () => ({
  ThinkingLevel: { LOW: "LOW" },
  GoogleGenAI: class { models = provider; },
}));
vi.mock("../src/lib/server/config", () => ({
  priceRate: () => ({ input: 0.25, output: 1.5, cached: 0.025, date: "2027-01-01" }),
}));
vi.mock("../src/lib/server/store", () => ({
  AppError: class extends Error {
    constructor(message: string, public status = 400, public code?: string) { super(message); }
  },
}));
import { generate } from "../src/lib/server/ai";

const success = () => ({
  text: '{"answer":"Synthetic answer"}',
  modelVersion: "gemini-3.1-flash-lite",
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
  candidates: [{ finishReason: "STOP" }],
});
beforeEach(() => {
  provider.generateContent.mockReset();
  vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-unit-test-key");
  vi.stubEnv("GEMINI_FDE_TALENT_HUNT_KEY", "");
  vi.stubEnv("GEMINI_BASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("recovers from a temporary model error and records both attempts honestly", async () => {
  provider.generateContent.mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce(success());
  const usage: Usage[] = [];
  await expect(generate("Resume extraction", "Synthetic system", "Synthetic resume", usage)).resolves.toEqual({ answer: "Synthetic answer" });
  expect(provider.generateContent).toHaveBeenCalledTimes(2);
  expect(usage).toHaveLength(2);
  expect(usage[0]).toMatchObject({ stage: "Resume extraction", status: "error", input: null, output: null, cost: null });
  expect(usage[1]).toMatchObject({ stage: "Resume extraction", status: "success", input: 100, output: 20 });
  expect(usage[1].cost).toBeGreaterThan(0);
  expect(usage[0].id).not.toBe(usage[1].id);
});

it("stops after one retry when the provider stays unavailable", async () => {
  provider.generateContent.mockRejectedValue({ status: 503 });
  const usage: Usage[] = [];
  await expect(generate("Sentiment evaluation", "Synthetic system", "Synthetic message", usage)).rejects.toMatchObject({ status: 502, code: "model_unavailable" });
  expect(provider.generateContent).toHaveBeenCalledTimes(2);
  expect(usage.map(row => row.status)).toEqual(["error", "error"]);
});

it.each([400, 401, 403, 429])("does not retry provider status %s", async status => {
  provider.generateContent.mockRejectedValue({ status });
  const usage: Usage[] = [];
  await expect(generate("Answer generation", "Synthetic system", "Synthetic question", usage)).rejects.toBeInstanceOf(Error);
  expect(provider.generateContent).toHaveBeenCalledTimes(1);
  expect(usage).toHaveLength(1);
});

it("preserves known usage without retrying an invalid JSON answer", async () => {
  provider.generateContent.mockResolvedValue({ ...success(), text: "Incomplete {" });
  const usage: Usage[] = [];
  await expect(generate("Answer generation", "Synthetic system", "Synthetic question", usage)).rejects.toMatchObject({ status: 502 });
  expect(provider.generateContent).toHaveBeenCalledTimes(1);
  expect(usage[0]).toMatchObject({ status: "error", input: 100, output: 20 });
  expect(usage[0].cost).toBeGreaterThan(0);
});

it("keeps the retry inside the original stage deadline", async () => {
  let clock = 1000000;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  provider.generateContent.mockImplementationOnce(async () => { clock += 2000; throw { status: 503 }; }).mockResolvedValueOnce(success());
  await generate("Sentiment evaluation", "Synthetic system", "Synthetic message", []);
  expect(provider.generateContent.mock.calls[0][0].config.httpOptions.timeout).toBe(15000);
  expect(provider.generateContent.mock.calls[1][0].config.httpOptions.timeout).toBe(13000);
});

it("does not start another attempt when the stage budget is nearly spent", async () => {
  let clock = 1000000;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  provider.generateContent.mockImplementation(async () => { clock += 14500; throw { status: 503 }; });
  const usage: Usage[] = [];
  await expect(generate("Sentiment evaluation", "Synthetic system", "Synthetic message", usage)).rejects.toMatchObject({ status: 502 });
  expect(provider.generateContent).toHaveBeenCalledTimes(1);
  expect(usage).toHaveLength(1);
});

it("rejects an expired request without calling the provider", async () => {
  const usage: Usage[] = [];
  await expect(generate("Answer generation", "Synthetic system", "Synthetic question", usage, Date.now() - 1000)).rejects.toMatchObject({ status: 504 });
  expect(provider.generateContent).not.toHaveBeenCalled();
  expect(usage).toHaveLength(0);
});

it("rejects an oversized credit prompt before calling or charging a model", async () => {
  vi.stubEnv("GEMINI_FDE_TALENT_HUNT_KEY", "synthetic-credit-key");
  const usage: Usage[] = [];
  await expect(generate("Answer generation", "Synthetic system", "a".repeat(200000), usage)).rejects.toMatchObject({ status: 413 });
  expect(provider.generateContent).not.toHaveBeenCalled();
  expect(usage).toHaveLength(0);
});
