import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseKnowledge, timelineSource } from "../src/lib/knowledge";
import { sourceBlocks, sourceDocument, sourceTitle, type SourceBlock } from "../src/lib/source-preview";

const sources = parseKnowledge(readFileSync(new URL("../data/alumnx-knowledge.txt", import.meta.url), "utf8"));

it("distinguishes program information from the Talent Hunt participant brief", () => {
  for (const source of sources) {
    expect(sourceDocument(source.url)).toEqual({ name: "Alumnx company and program overview", action: "Open program guide" });
    expect(source.url).not.toBe(timelineSource.url);
  }
  expect(sourceDocument(timelineSource.url)).toEqual({ name: "FDE Talent Hunt participant guide", action: "Open Talent Hunt brief" });
  expect(sourceDocument("https://example.com/document")).toEqual({ name: "Source document", action: "Open source document" });
  expect(sourceDocument("invalid URL").name).toBe("Source document");
});

it("keeps each program paired with its exact audience and fee", () => {
  const source = sources.find(source => source.id === "KB-3-1")!;
  const table = sourceBlocks(source).find(block => block.kind === "table")!;
  expect(table.kind).toBe("table");
  if (table.kind !== "table") throw new Error("Program table not found");
  expect(table.headers).toEqual(["Program", "Who it is for", "Fee (per participant)"]);
  expect(table.rows).toHaveLength(3);
  expect(table.rows[0]).toEqual([
    "AI FDE Accelerator (Standard)",
    "Engineers with 1 to 8 years of experience moving into AI and FDE roles",
    "₹20,060 incl. GST\n(₹17,000 + 18% GST)",
  ]);
  expect(table.rows[1][0]).toBe("AI FDE Accelerator with Placement Support");
  expect(table.rows[1][2]).toBe("₹25,000 incl. GST\n(₹21,186 + 18% GST)");
  expect(table.rows[2][0]).toBe("Personalised AI Mentorship");
  expect(table.rows[2][2]).toBe("₹1,25,000\n(₹1,05,932 + 18% GST)");
  expect(sourceTitle(source.title)).toBe("Our programs and curriculum");
});

function contents(block: SourceBlock): string {
  if (block.kind === "table") return [...block.headers, ...block.rows.flat()].join("\n");
  if (block.kind === "list") return block.items.join("\n");
  return block.text;
}
const words = (text: string) => text.replace(/^[\t ]*[*•]\s+/gm, "").replace(/\s+/g, " ").trim();

it("preserves all passage words and their order across the complete corpus", () => {
  for (const source of [...sources, timelineSource]) {
    const body = source.text.replace(/\r\n?/g, "\n");
    const [first, ...rest] = body.split("\n");
    const expected = sourceTitle(first) === sourceTitle(source.title) ? rest.join("\n") : body;
    expect(words(sourceBlocks(source).map(contents).join("\n")), source.id).toBe(words(expected));
  }
});

it("preserves incomplete table rows without inventing the missing fee", () => {
  const source = { title: "Excerpt", text: "Program\n\tWho it is for\n\tFee (per participant)\n\tPlan A\n\tEngineers\n\t₹100\n\tPlan B\n\tSenior professionals" };
  const blocks = sourceBlocks(source);
  expect(blocks[0]).toEqual({ kind: "table", headers: ["Program", "Who it is for", "Fee (per participant)"], rows: [["Plan A", "Engineers", "₹100"]] });
  expect(blocks.slice(1)).toEqual([{ kind: "paragraph", text: "Plan B" }, { kind: "paragraph", text: "Senior professionals" }]);
});

it("leaves an unrecognised table or a passage continuation readable without guessing columns", () => {
  const source = { title: "Excerpt", text: "Other fields\n\tValue one\n\tValue two\n* A fact from the source." };
  expect(sourceBlocks(source)).toEqual([
    { kind: "paragraph", text: "Other fields" },
    { kind: "paragraph", text: "Value one" },
    { kind: "paragraph", text: "Value two" },
    { kind: "list", items: ["A fact from the source."] },
  ]);
});
