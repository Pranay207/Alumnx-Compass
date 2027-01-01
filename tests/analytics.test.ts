import { expect, it } from "vitest";
import { analytics, conversationsInPeriod } from "../src/lib/analytics";
import type { Conversation, Usage } from "../src/lib/types";
it("counts one question after a retry while retaining every attempt's feedback and cost", () => {
  const usage: Usage = { id: "attempt", stage: "Answer generation", model: "test", input: 100, output: 20,
    cached: 0, thinking: 0, cost: 0.001, duration: 5, status: "error", rate: null };
  const value: Conversation = { id: "conversation", title: "Fees", createdAt: "", updatedAt: "", messages: [
    { id: "question", role: "user", text: "What is the Standard plan fee?", createdAt: "" },
    { id: "preview", role: "assistant", replyTo: "question", text: "Source preview", createdAt: "", category: "Programs", preview: true, feedback: "Not happy", usage: [usage] },
    { id: "answer", role: "assistant", replyTo: "question", text: "The plan fee.", createdAt: "", category: "Fees", feedback: "Happy", usage: [{ ...usage, id: "success", status: "success", cost: 0.002 }] },
  ] };
  const result = analytics([value]);
  expect(result.queries).toBe(1);
  expect(result.categories.reduce((sum, category) => sum + category.value, 0)).toBe(1);
  expect(result.categories.find(category => category.name === "Fees")?.value).toBe(1);
  expect(result.categories.find(category => category.name === "Programs")?.value).toBe(0);
  expect(result.humanCount).toBe(2);
  expect(result.satisfaction).toBe(50);
  expect(result.totals.input).toBe(200);
  expect(result.totals.output).toBe(40);
  expect(result.totals.cost).toBeCloseTo(0.003);
});
it("categorises unanswered questions and legacy replies without inventing questions from orphan answers", () => {
  const value: Conversation = { id: "conversation", title: "Questions", createdAt: "", updatedAt: "", messages: [
    { id: "orphan", role: "assistant", text: "Old answer outside its question's date range.", category: "Jobs", createdAt: "" },
    { id: "legacy-question", role: "user", text: "How can I prepare for interviews?", createdAt: "" },
    { id: "legacy-answer", role: "assistant", text: "Career guidance.", category: "Careers", createdAt: "" },
    { id: "pending-question", role: "user", text: "What are the program fees?", createdAt: "" },
  ] };
  const result = analytics([value]);
  expect(result.queries).toBe(2);
  expect(result.categories.find(category => category.name === "Careers")?.value).toBe(1);
  expect(result.categories.find(category => category.name === "Fees")?.value).toBe(1);
  expect(result.categories.find(category => category.name === "Jobs")?.value).toBe(0);
});
it("limits date ranges by message time rather than importing an old conversation's whole history", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const conversation: Conversation = {
    id: "test",
    title: "Test",
    createdAt: "2026-11-01T12:00:00Z",
    updatedAt: new Date(now).toISOString(),
    messages: [
      {
        id: "old",
        role: "user",
        text: "Old question",
        createdAt: "2026-11-01T12:00:00Z",
      },
      {
        id: "old-answer",
        role: "assistant",
        text: "",
        createdAt: "2026-11-01T12:00:01Z",
        feedback: "Not happy",
      },
      {
        id: "new",
        role: "user",
        text: "New question",
        createdAt: "2026-12-31T12:00:00Z",
      },
      {
        id: "new-answer",
        role: "assistant",
        text: "",
        createdAt: "2026-12-31T12:00:01Z",
        feedback: "Happy",
      },
    ],
  };
  const filtered = conversationsInPeriod([conversation], 7, now);
  expect(analytics(filtered)).toMatchObject({
    queries: 1,
    humanCount: 1,
    satisfaction: 100,
  });
  expect(
    analytics(conversationsInPeriod([conversation], null, now)),
  ).toMatchObject({ queries: 2, humanCount: 2, satisfaction: 50 });
  expect(conversation.messages).toHaveLength(4);
});
