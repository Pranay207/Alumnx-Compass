import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Source } from "../types";
import { parseKnowledge, timelineSource } from "../knowledge";
export async function knowledge(): Promise<Source[]> {
  const text = await readFile(
    path.join(process.cwd(), "data", "alumnx-knowledge.txt"),
    "utf8",
  );
  const cached = parseKnowledge(text);
  cached.push(timelineSource);
  return cached;
}
