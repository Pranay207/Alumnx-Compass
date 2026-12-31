import type { Source } from "./types";
export type KnowledgeChunk = Source & {
  section: string;
  charStart: number;
  charEnd: number;
};
export const KNOWLEDGE_SOURCE_URL =
  "https://docs.google.com/document/d/1XV5_rqBboCG7tc4SBrIL7GI1VSVTtpEV2TO4MlVrtyk/edit";
export const timelineSource: Source = {
  id: "BRIEF-TIMELINE",
  title: "FDE Talent Hunt — official dates and eligibility",
  text: "The official FDE Talent Hunt brief states: participation is individual and is open to graduates of 2026 or earlier. Launch: Tuesday, 29 December 2026 at 11:00 AM IST. Architecture submission: by 2 January 2027. Final deliverables: GitHub repository URL with a README explaining setup, deployed application URL, and a 2–3 minute explanation video, by 3 January 2027 at 23:59:59 IST. The top 10 receive interview calls. The top 2 are announced as interns on 7 January 2027 and receive paid two-month FDE internships. Ranks 3–5 receive personal referrals from Vijender for FDE and AI Engineer roles. Every participant receives a certificate. Internship starts on 8 January 2027. Daily support sessions with Vijender run from 8:30 to 9 PM IST; the meeting link is shared in the WhatsApp group.",
  url: "https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit",
};
export function parseKnowledgeChunks(text: string): KnowledgeChunk[] {
  // Exclude the cover and contents list: their repeated headings skew retrieval.
  const normalized = text.replace(
    /^[\t ]+(?=\d+(?:\.\d+)?\.?[\t ]{2,}[A-Z])/gm,
    "",
  );
  const start = /^1\.[\t ]+About Alumnx AI Labs\s*$/m.exec(normalized);
  const body = start ? normalized.slice(start.index) : normalized;
  const sections = body.split(/(?=^\d+(?:\.\d+)?\.?[\t ]{2,}[A-Z])/m);
  return sections
    .filter((s) => s.trim().length > 100)
    .flatMap((section, index) => {
      const title = section
        .trim()
        .split(/\r?\n/)[0]
        .trim()
        .replace(/\s+/g, " ");
      const chunks: KnowledgeChunk[] = [];
      for (
        let offset = 0, chunk = 0;
        offset < section.length;
        offset += 3800, chunk++
      ) {
        const start = Math.max(0, offset - 250),
          end = Math.min(section.length, offset + 3800);
        const raw = section.slice(start, end);
        chunks.push({
          id: `KB-${index + 1}-${chunk + 1}`,
          title: title.slice(0, 110),
          text: raw.trim(),
          url: KNOWLEDGE_SOURCE_URL,
          section: title,
          charStart: start + raw.length - raw.trimStart().length,
          charEnd: end - (raw.length - raw.trimEnd().length),
        });
      }
      return chunks;
    });
}
export function parseKnowledge(text: string): Source[] {
  return parseKnowledgeChunks(text).map(({ id, title, text, url }) => ({
    id,
    title,
    text,
    url,
  }));
}
