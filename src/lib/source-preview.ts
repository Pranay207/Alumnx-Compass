import type { Source } from "./types";
import { KNOWLEDGE_SOURCE_URL, timelineSource } from "./knowledge";

export type SourceBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; headers: readonly string[]; rows: string[][] };

const tables: readonly (readonly string[])[] = [
  ["Program", "Who it is for", "Fee (per participant)"],
  ["Area", "What it is"],
  ["When", "What happens"],
  ["Week", "Theme and dates", "Daily topics (Mon to Fri)", "Weekly project and Saturday"],
  ["Role", "Main focus", "Typical tools"],
  ["#", "Project", "Domain"],
];

export function sourceTitle(title: string) {
  return title.replace(/^\d+(?:\.\d+)*\.?\s+/, "").trim();
}

function documentId(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== "https://docs.google.com") return undefined;
    return /^\/document\/d\/([^/]+)/.exec(parsed.pathname)?.[1];
  } catch {
    return undefined;
  }
}

export function sourceDocument(url: string) {
  const id = documentId(url);
  if (id && id === documentId(KNOWLEDGE_SOURCE_URL)) return {
    name: "Alumnx company and program overview",
    action: "Open program guide",
  };
  if (id && id === documentId(timelineSource.url)) return {
    name: "FDE Talent Hunt participant guide",
    action: "Open Talent Hunt brief",
  };
  return { name: "Source document", action: "Open source document" };
}

export function sourceBlocks(source: Pick<Source, "title" | "text">): SourceBlock[] {
  const lines = source.text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: SourceBlock[] = [];
  let cursor = 0;
  while (cursor < lines.length && !lines[cursor].trim()) cursor += 1;
  if (sourceTitle(lines[cursor] ?? "") === sourceTitle(source.title)) cursor += 1;

  while (cursor < lines.length) {
    const line = lines[cursor].trim();
    if (!line) {
      cursor += 1;
      continue;
    }
    const headers = tables.find((columns) => columns.every((header, index) =>
      lines[cursor + index]?.trim() === header &&
      (index === 0 || lines[cursor + index].startsWith("\t")),
    ));
    if (headers) {
      let next = cursor + headers.length;
      const cells: string[] = [];
      while (next < lines.length && lines[next].startsWith("\t") && lines[next].trim()) {
        let cell = lines[next].trim();
        next += 1;
        while (next < lines.length && !lines[next].startsWith("\t")) {
          cell += "\n" + lines[next];
          next += 1;
        }
        cells.push(cell.trim());
      }
      const count = Math.floor(cells.length / headers.length);
      if (count) {
        blocks.push({
          kind: "table",
          headers,
          rows: Array.from({ length: count }, (_, row) => cells.slice(
            row * headers.length, (row + 1) * headers.length,
          )),
        });
        // Preserve an incomplete row as text; never fill missing source cells.
        for (const text of cells.slice(count * headers.length)) {
          blocks.push({ kind: "paragraph", text });
        }
        cursor = next;
        continue;
      }
    }
    if (/^[*•]\s+/.test(line)) {
      const items: string[] = [];
      while (cursor < lines.length && /^[*•]\s+/.test(lines[cursor].trim())) {
        items.push(lines[cursor].trim().replace(/^[*•]\s+/, ""));
        cursor += 1;
      }
      blocks.push({ kind: "list", items });
    } else {
      blocks.push({ kind: "paragraph", text: line });
      cursor += 1;
    }
  }
  return blocks;
}
