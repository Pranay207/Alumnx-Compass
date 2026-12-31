import { expect, it } from "vitest";
import { previewAnswer } from "../src/lib/preview";
import { timelineSource } from "../src/lib/knowledge";
import type { Source } from "../src/lib/types";
import { readFileSync } from "node:fs";
import { parseKnowledge } from "../src/lib/knowledge";
const event: Source = {
  id: "event",
  title: "FDE Talent Hunt",
  url: "https://example.test/event",
  text: "Daily support sessions, submission deadlines and interview calls are provided for participants.",
};
const classes: Source = {
  id: "classes",
  title: "Accelerator schedule",
  url: "https://example.test/classes",
  text: "Live classes run from 9 PM to 10 PM IST, Monday to Friday.\n\nThe Standard fee is listed in the program guide.",
};
it.each(["hi", "hello", "zxqvbnm"])("does not pull unrelated passages for %s", query => {
  const result = previewAnswer(query, [event, classes, { ...event, text: "Hiring teams value shipped projects." }], true);
  expect(result.sources).toEqual([]);
  expect(result.text).toContain("couldn’t find a relevant source passage");
});
it("selects schedule evidence across the retrieved set rather than blindly quoting the first hit", () => {
  const result = previewAnswer(
    "I finish work in the evening. When can I join the weekday teaching sessions?",
    [event, classes],
    true,
  );
  expect(result.text).toContain("9 PM to 10 PM");
  expect(result.sources.map((source) => source.id)).toContain("classes");
});
it("does not confuse a refund deadline with the Talent Hunt timeline during an outage", () => {
  const result = previewAnswer(
    "What is the official refund policy and exact refund deadline?",
    [event, classes, timelineSource],
    true,
  );
  expect(result.text).toContain("couldn’t find the requested policy");
  expect(result.text).not.toContain("January");
  expect(result.sources).toEqual([]);
});
it("finds the weekday class time in the real supplied KB during a model outage", () => {
  const corpus = parseKnowledge(
    readFileSync("data/alumnx-knowledge.txt", "utf8"),
  );
  const result = previewAnswer(
    "I finish work in the evening. When can I join the weekday teaching sessions?",
    corpus,
    true,
  );
  expect(result.text).toMatch(
    /9(?::00)?\s*(?:PM)?\s*(?:to|-|–|—)\s*10(?::00)?\s*PM/i,
  );
  expect(result.sources.some((source) => source.id === "KB-4-1")).toBe(true);
});
it("uses current event facts without announcing a conflict that no longer exists", () => {
  const result = previewAnswer(
    "What is the Talent Hunt eligibility and result date?",
    [timelineSource],
    true,
  );
  expect(result.text).toContain("graduates of 2026 or earlier");
  expect(result.text).toContain("7 January 2027");
  expect(result.text).not.toContain("different Talent Hunt dates");
  expect(result.text).not.toContain("28 December");
  expect(result.sources).toEqual([timelineSource]);
});
