import { beforeEach, expect, it, vi } from "vitest";
import { emptyProfile, type Conversation, type Source, type Usage } from "../src/lib/types";
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/ai", () => ({ generate: vi.fn() }));
vi.mock("../src/lib/server/jobs", () => ({ searchJobs: vi.fn() }));
vi.mock("../src/lib/server/resume", () => ({ readResumeText: vi.fn() }));
vi.mock("../src/lib/server/knowledge", () => ({ knowledge: vi.fn() }));
vi.mock("../src/lib/server/retrieval", () => ({ retrieveKnowledge: vi.fn() }));
vi.mock("../src/lib/server/config", () => ({ aiConfigured: () => true }));
vi.mock("../src/lib/server/store", () => ({
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
      public code?: string,
    ) {
      super(message);
    }
  },
}));
import { generate } from "../src/lib/server/ai";
import { searchJobs } from "../src/lib/server/jobs";
import { knowledge } from "../src/lib/server/knowledge";
import { retrieveKnowledge } from "../src/lib/server/retrieval";
import { reply } from "../src/lib/server/agent";
import { AppError } from "../src/lib/server/store";
const source: Source = {
  id: "fees",
  title: "Program fees",
  text: "The program fee is ₹20,060.",
  url: "https://example.test/knowledge",
};
function conversation(): Conversation {
  return {
    id: "test",
    title: "Test",
    createdAt: "",
    updatedAt: "",
    messages: [],
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(knowledge).mockResolvedValue([source]);
  vi.mocked(retrieveKnowledge).mockResolvedValue({
    sources: [source],
    method: "keyword",
  });
  vi.mocked(generate).mockImplementation(async (stage: string) =>
    stage === "Sentiment evaluation"
      ? { value: "Neutral", reason: "A question." }
      : {
          answer: "The program fee is ₹20,060.",
          sourceIds: ["fees"],
          category: "Fees",
        },
  );
});
it("rejects fabricated citation IDs instead of returning unsupported references", async () => {
  vi.mocked(generate).mockResolvedValueOnce({
    answer: "Invented answer",
    sourceIds: ["not-in-context"],
    category: "Fees",
  });
  const answer = await reply(conversation(), "What is the program fee?");
  expect(answer.error).toBe(true);
  expect(answer.sources).toBeUndefined();
  expect(answer.text).not.toContain("Invented answer");
});
it("supplies the current corrected profile for program advice, without inventing unknown experience", async () => {
  const value = conversation();
  value.profile = { ...emptyProfile, skills: ["Python", "Python"], targetRole: "AI Engineer", location: "Hyderabad" };
  value.summary = "Earlier, the user targeted Frontend Developer.";
  const answer = await reply(value, "Which Alumnx program fits my profile?");
  expect(answer.text).toMatch(/^Your professional experience isn’t saved yet, so this recommendation is provisional\./);
  const call = vi.mocked(generate).mock.calls.find((call) => call[0] === "Answer generation")!;
  const payload = JSON.parse(call[2]);
  expect(payload.savedProfile).toMatchObject({ skills: ["Python"], experienceYears: null, targetRole: "AI Engineer" });
  expect(call[1]).toContain("prefer them over older conflicting memory");
  expect(call[1]).toContain("Null experience means unknown");
  expect(call[1]).toContain("do not call it an ideal, best or confirmed fit");
  expect(call[1]).toContain("Never print internal values");
  expect(call[1]).toContain("one row per program");
  expect(payload.knowledge).toEqual([source]);
});
it("includes saved profile corrections when recalling personal facts after older memory exists", async () => {
  const value = conversation();
  value.summary = "The user previously had 1 year of experience.";
  value.profile = { ...emptyProfile, experienceYears: 3, targetRole: "AI Engineer" };
  await reply(value, "Recall my experience and target role");
  const call = vi.mocked(generate).mock.calls.find((call) => call[0] === "Answer generation")!;
  expect(JSON.parse(call[2]).savedProfile.experienceYears).toBe(3);
});
it("keeps canonical evidence available when generation times out and preserves failed usage", async () => {
  vi.mocked(generate).mockImplementationOnce(
    async (_stage, _system, _input, usage) => {
      usage.push({
        id: "failed",
        stage: "Answer generation",
        model: "test",
        input: null,
        output: null,
        cached: 0,
        thinking: 0,
        cost: null,
        duration: 35000,
        status: "error",
        rate: null,
      });
      throw new AppError("Timeout", 504);
    },
  );
  const answer = await reply(conversation(), "What is the program fee?");
  expect(answer.preview).toBe(true);
  expect(answer.text).toContain("did not finish in time");
  expect(answer.text.length).toBeLessThan(250);
  expect(answer.sources?.[0].text).toContain("₹20,060");
  expect(answer.sources?.[0].id).toBe("fees");
  expect(answer.usage?.[0]).toMatchObject({ status: "error", cost: null });
  expect(vi.mocked(generate).mock.calls.map(call => call[0])).toEqual(["Answer generation"]);
});

it.each(["hi", "Hello!", "hii 👋", "hey Compass", "good evening"])("answers the greeting %s without a model, retrieval, or unrelated sources", async query => {
  const answer = await reply(conversation(), query);
  expect(answer.text).toContain("Hi! I’m Alumnx Compass.");
  expect(answer.sources).toBeUndefined();
  expect(answer.usage).toEqual([]);
  expect(answer.sentiment?.value).toBe("Unknown");
  expect(generate).not.toHaveBeenCalled();
  expect(knowledge).not.toHaveBeenCalled();
  expect(retrieveKnowledge).not.toHaveBeenCalled();
});

it("answers the actual question when a greeting precedes a program question", async () => {
  const answer = await reply(conversation(), "Hi, what are the program fees?");
  expect(answer.text).toContain("₹20,060");
  expect(generate).toHaveBeenCalled();
});
it("persists explicit memory even if summarisation fails, then recalls it without a second answer call", async () => {
  const value = conversation();
  value.messages = Array.from({ length: 22 }, (_, index) => ({
    id: String(index),
    role: index % 2 ? "assistant" : "user",
    text:
      index === 0
        ? "I have 4 years of React experience and can attend in the evening."
        : index % 2
          ? "Program guidance."
          : "Keep my goals in mind.",
    createdAt: "",
  }));
  vi.mocked(generate).mockRejectedValueOnce(new AppError("Timeout", 504));
  const answer = await reply(value, "Recall my experience and availability");
  expect(value.memorySource).toBe("transcript");
  expect(value.memoryThrough).toBe(10);
  expect(answer.text).toContain("4 years");
  expect(answer.text).toContain("evening");
  expect(retrieveKnowledge).not.toHaveBeenCalled();
  expect(vi.mocked(generate).mock.calls.map((call) => call[0])).toEqual([
    "Conversation memory",
    "Sentiment evaluation",
  ]);
});
it("asks for a role when no profile or search keyword exists", async () => {
  const answer = await reply(
    conversation(),
    "Find matching jobs for my resume",
  );
  expect(searchJobs).not.toHaveBeenCalled();
  expect(answer.text).toContain("which role");
});
it("labels a source fallback during a provider outage without accepting an invalid citation", async () => {
  vi.mocked(generate).mockRejectedValueOnce(
    new AppError("Gemini unavailable", 502, "model_unavailable"),
  );
  const answer = await reply(conversation(), "What is the program fee?");
  expect(answer.error).not.toBe(true);
  expect(answer.preview).toBe(true);
  expect(answer.text).toContain("unavailable at the moment");
  expect(answer.sources?.[0].text).toContain("₹20,060");
  expect(answer.text.length).toBeLessThan(250);
});
