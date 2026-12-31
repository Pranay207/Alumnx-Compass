import type { Message } from "./types";
import { isPersonalRecall } from "./domain";

/** Verbatim user evidence remains useful when the summarisation service is slow. */
export function userStatements(messages: Message[]) {
  return [
    ...new Set(
      messages
        .filter((message) => message.role === "user")
        .map((message) => message.text.trim())
        .filter(
          (text) =>
            text &&
            !isPersonalRecall(text) &&
            !text.endsWith("?") &&
            /\b(?:i|my|we|our)\b/i.test(text) &&
            !/^(?:keep|remember) my .*(?:in mind|preferences)[.!]?$/i.test(
              text,
            ),
        ),
    ),
  ];
}

export function transcriptMemory(previous: string, older: Message[]) {
  const evidence = userStatements(older)
    .map((text) => `- ${text.slice(0, 800)}`)
    .join("\n");
  const parts = [previous.slice(0, 3000), evidence.slice(-1900)].filter(
    Boolean,
  );
  return parts.join("\n\n").slice(0, 5000);
}

export function recallMemory(summary: string, recent: Message[]) {
  const updates = userStatements(recent).filter(
    (text) => !summary.includes(text),
  );
  return (
    "Here is what you have shared:\n\n" +
    summary +
    (updates.length
      ? "\n\nMore recent statements from you:\n" +
        updates.map((text) => `- ${text}`).join("\n")
      : "")
  );
}
