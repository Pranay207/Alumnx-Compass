import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseKnowledge } from "../src/lib/knowledge";
import { retrieve } from "../src/lib/domain";
import { previewAnswer } from "../src/lib/preview";
const sources = parseKnowledge(
  readFileSync(
    new URL("../data/alumnx-knowledge.txt", import.meta.url),
    "utf8",
  ),
);
const cases: [string, RegExp][] = [
  ["What are the program fees and what is included?", /20,060/],
  ["What does the placement support plan cost?", /25,000/],
  ["What is the mentorship fee?", /1,25,000/],
  ["Who founded Alumnx?", /Vijender Pochampally/],
  ["What is Vijender's education?", /IIT Guwahati/],
  ["What is the Alumnx contact email?", /support@alumnx.com/],
  ["Where is the office?", /Kondapur/],
  ["When does the accelerator start?", /18 Jan/],
  ["What time are weekday live sessions?", /9 to 10 PM/],
  ["When is the daily assessment?", /7:30 to 8 PM/],
  ["What are the TA support hours?", /11 AM to 1 PM/],
  ["What happens on Saturday?", /11 AM to 4 PM/],
  ["When is demo day?", /27 Feb/],
  ["How long is the accelerator?", /6.week/],
  ["What is the capstone project?", /AI Orchard Agent/],
  ["Does Alumnx guarantee a job?", /do not guarantee a job/],
  ["Who gets a personal referral?", /top 10/i],
  ["How many leaders are in mentorship?", /5 leaders/],
  ["How long is mentorship priority support?", /6 months/],
  ["What is an FDE?", /customer/],
  ["What does an ML engineer do?", /Trains/],
  ["What does a data scientist do?", /Analyses/],
  ["What is a practical career roadmap?", /LLM APIs/],
  ["What should I prepare for interviews?", /fundamentals/],
  ["Can I learn while working full time?", /60 to 90/],
  ["What common mistakes should I avoid?", /Tutorial hopping/],
  ["Tell me about the pet vet clinic agent", /appointment/],
  ["Tell me about the research Q&A project", /hundreds of PDFs/],
  ["Tell me about the capacitor project", /conveyor/],
  ["What is the farm drone project?", /solar.powered/i],
];
it.each(cases)("retrieves evidence for: %s", (query, evidence) => {
  expect(
    retrieve(query, sources)
      .map((source) => source.text)
      .join("\n"),
  ).toMatch(evidence);
});
it("excludes the cover and contents list from retrieval", () => {
  expect(sources[0].title).toBe("1. About Alumnx AI Labs");
});
it("keeps indented founder and event headings as distinct source sections", () => {
  expect(
    sources.some((source) => source.title === "2. About Vijender Pochampally"),
  ).toBe(true);
  expect(sources.some((source) => source.title === "6. FDE Talent Hunt")).toBe(
    true,
  );
  expect(
    sources
      .filter((source) => source.title.includes("Success stories"))
      .every((source) => !source.text.includes("6.  FDE Talent Hunt")),
  ).toBe(true);
});
it("returns a fee passage for the chat starter, even with current-message history", () => {
  const query = "What are the program fees and what is included?";
  const selected = retrieve(query, sources, query);
  expect(selected[0].title).toBe("3. Our programs and curriculum");
  const feeSource = selected.find((item) => /₹|\bfees?\b/i.test(item.text));
  expect(feeSource?.text).toMatch(/20,060/);
});
it("formats the fee preview and cites only the source it uses", () => {
  const query = "What are the program fees and what is included?";
  const preview = previewAnswer(query, retrieve(query, sources, query));
  expect(preview.text).toContain("**AI FDE Accelerator — Standard:** ₹20,060");
  expect(preview.text).toContain("₹25,000");
  expect(preview.text).toContain("₹1,25,000");
  expect(preview.sources).toHaveLength(1);
  expect(preview.sources[0].text).toContain("₹20,060");
});
it("does not attach unrelated sources to an unknown answer", () => {
  expect(previewAnswer("quantumzebra", [])).toEqual({
    text: expect.stringContaining("couldn’t find"),
    sources: [],
  });
});
