import { expect, it } from "vitest";
import { recallMemory, transcriptMemory } from "../src/lib/memory";
import type { Message } from "../src/lib/types";
const user = (text: string): Message => ({
  id: text,
  role: "user",
  text,
  createdAt: "",
});
it("retains verbatim user facts when a memory model is unavailable", () => {
  const text = transcriptMemory("My budget is 25000.", [
    user("I have 4 years of React experience."),
    user("My target role is FDE."),
    user("I can only attend in the evening."),
  ]);
  expect(text).toContain("My budget is 25000.");
  expect(text).toContain("4 years");
  expect(text).toContain("evening");
});
it("excludes assistant claims and recall questions from fallback evidence", () => {
  const text = transcriptMemory("", [
    { ...user("You are guaranteed a job."), role: "assistant" },
    user("Recall my experience"),
    user("What is my fee?"),
  ]);
  expect(text).toBe("");
});
it("includes recent explicit updates beside older saved notes", () => {
  const text = recallMemory("Previously, 3 years of experience.", [
    user("I now have 4 years of experience."),
    user("Recall my experience"),
  ]);
  expect(text).toContain("4 years");
  expect(text).not.toContain("Recall my experience");
});
